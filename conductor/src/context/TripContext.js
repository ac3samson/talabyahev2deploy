import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { api } from '../api';
import {
  allocateTicketId,
  clearPendingReceipt,
  clearTicketQueue,
  enqueuePrintSync,
  enqueueTicket,
  formatLocalTime,
  loadPrintQueue,
  removePrintSync,
  isLocalTicketId,
  isPendingOfflineTicket,
  loadFareCache,
  loadPendingReceipt,
  loadTicketQueue,
  lookupCachedFare,
  manilaDateStamp,
  noteTicketIdUsed,
  saveFareCache,
  savePendingReceipt,
  saveTicketQueue,
  updateQueuedPrintCount,
} from '../offline/ticketQueue';
import { roundMoney } from '../utils/money';

const TripContext = createContext(null);
const STORAGE_KEY = 'talabyahe_trip_data';
const INSPECTOR_STORAGE_KEY = 'talabyahe_inspector_data';
const CASHIER_STORAGE_KEY = 'talabyahe_cashier_data';
const HEARTBEAT_MS = 15000;

function normalizeTrip(trip) {
  if (!trip) return null;
  return {
    id: trip.id,
    routeId: trip.routeId,
    routeName: trip.routeName,
    busId: trip.busId,
    busPlate: trip.busPlate,
    stops: trip.stops || [],
    conductorId: trip.conductorId,
    conductorName: trip.conductorName,
  };
}

function normalizeTickets(list) {
  return (list || []).map((ticket) => {
    const baggageFee = roundMoney(ticket.baggageFee || 0);
    const totalFare = roundMoney(ticket.fare || 0);
    const passengerFare = roundMoney(Math.max(0, totalFare - baggageFee));
    const baseFare = roundMoney(ticket.baseFare ?? passengerFare);
    return {
      id: ticket.id,
      from: ticket.from,
      to: ticket.to,
      fare: totalFare,
      baseFare,
      discountApplied: !!ticket.discountApplied,
      discountPercent:
        ticket.discountPercent ??
        (ticket.discountApplied && baseFare > 0
          ? Math.round((1 - passengerFare / baseFare) * 100)
          : ticket.discountApplied
            ? 20
            : 0),
      discountType: ticket.discountType || null,
      baggageFee,
      printCount: Number(ticket.printCount || 0),
      printTimes: Array.isArray(ticket.printTimes) ? ticket.printTimes : [],
      issuedAt: ticket.issuedAt,
      time: ticket.time,
      conductor: ticket.conductor,
      tripId: ticket.tripId,
      routeId: ticket.routeId,
      pendingSync: !!ticket.pendingSync || isLocalTicketId(ticket.id),
    };
  });
}

function mapCreatedTicket(created, extras = {}) {
  const baggage = roundMoney(created.baggageFee || extras.baggageFee || 0);
  const totalAmount = roundMoney(created.fare);
  const passengerAmount = roundMoney(Math.max(0, totalAmount - baggage));
  const regular = roundMoney(created.baseFare ?? passengerAmount);
  const applied = !!created.discountApplied;
  const computedPercent =
    applied && regular > 0 ? Math.round((1 - passengerAmount / regular) * 100) : 0;
  return {
    id: created.id,
    from: created.from,
    to: created.to,
    fare: totalAmount,
    baseFare: regular,
    discountApplied: applied,
    discountPercent: applied ? extras.discountPercent ?? computedPercent ?? 20 : 0,
    discountType: applied ? extras.discountType || created.discountType || null : null,
    baggageFee: baggage,
    printCount: Number(created.printCount || extras.printCount || 0),
    printTimes: Array.isArray(created.printTimes) ? created.printTimes : extras.printTimes || [],
    issuedAt: created.issuedAt,
    time: created.time,
    conductor: created.conductor,
    tripId: created.tripId,
    routeId: created.routeId,
    pendingSync: false,
  };
}

/** Sends print counts/times recorded offline for tickets that already exist on the server. */
async function flushPrintQueue() {
  const queue = await loadPrintQueue();
  for (const entry of queue) {
    try {
      await api.tickets.recordPrint(entry.ticketId, {
        printCount: entry.printCount,
        printTimes: entry.printTimes,
      });
      await removePrintSync(entry.ticketId, entry.printCount);
    } catch {
      // Keep for the next attempt (offline, or ticket not synced yet).
    }
  }
}

export function TripProvider({ children }) {
  const [conductor, setConductor] = useState(null);
  const [inspector, setInspector] = useState(null);
  const [cashier, setCashier] = useState(null);
  const [dayLocked, setDayLocked] = useState(false);
  const [dayRemittance, setDayRemittance] = useState(null);
  const [activeTrip, setActiveTrip] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [sessionReady, setSessionReady] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [pendingReceipt, setPendingReceipt] = useState(null);
  const appState = useRef(AppState.currentState);
  const conductorRef = useRef(null);
  const activeTripRef = useRef(null);
  const flushingRef = useRef(false);
  conductorRef.current = conductor;
  activeTripRef.current = activeTrip;

  const refreshQueueCount = useCallback(async () => {
    const queue = await loadTicketQueue();
    setPendingSyncCount(queue.length);
    return queue;
  }, []);

  const cacheFareMatrix = useCallback(async (routeId) => {
    if (!routeId) return null;
    const [regularRows, discountedRows] = await Promise.all([
      api.fares.list(),
      api.discountedFares.list(),
    ]);
    const regular = {};
    for (const row of regularRows) {
      if (row.routeId !== routeId) continue;
      regular[`${row.from}||${row.to}`] = Number(row.fare);
    }
    const discounted = { Senior: {}, PWD: {}, Student: {} };
    for (const row of discountedRows) {
      if (row.routeId !== routeId) continue;
      if (!discounted[row.discountType]) continue;
      discounted[row.discountType][`${row.from}||${row.to}`] = Number(row.fare);
    }
    const cache = { regular, discounted };
    await saveFareCache(routeId, cache);
    return cache;
  }, []);

  const rememberFareLookup = useCallback(async (routeId, from, to, discountType, baseFare, passengerFare) => {
    if (!routeId || !from || !to || baseFare == null) return;
    const cache = (await loadFareCache(routeId)) || { regular: {}, discounted: { Senior: {}, PWD: {}, Student: {} } };
    cache.regular = cache.regular || {};
    cache.discounted = cache.discounted || { Senior: {}, PWD: {}, Student: {} };
    const key = `${from}||${to}`;
    cache.regular[key] = Number(baseFare);
    if (discountType && discountType !== 'none' && passengerFare != null) {
      cache.discounted[discountType] = cache.discounted[discountType] || {};
      cache.discounted[discountType][key] = Number(passengerFare);
    }
    await saveFareCache(routeId, cache);
  }, []);

  const applyServerTrip = useCallback((data) => {
    if (data?.trip?.status === 'Active') {
      setActiveTrip(normalizeTrip(data.trip));
      setTickets((prev) => {
        const localPending = prev.filter((t) => isPendingOfflineTicket(t));
        const serverTickets = normalizeTickets(data.tickets);
        for (const t of serverTickets) noteTicketIdUsed(t.id);
        const serverIds = new Set(serverTickets.map((t) => t.id));
        const stillPending = localPending.filter((t) => !serverIds.has(t.id));
        return [...stillPending, ...serverTickets];
      });
      return data.trip;
    }
    setActiveTrip(null);
    setTickets((prev) => prev.filter((t) => isPendingOfflineTicket(t)));
    return null;
  }, []);

  const syncTripFromServer = async (employeeId) => {
    if (!employeeId) return null;
    const data = await api.trips.current(employeeId);
    return applyServerTrip(data);
  };

  const refreshDayLock = useCallback(async (employeeId) => {
    const id = employeeId || conductorRef.current?.id;
    if (!id) {
      setDayLocked(false);
      setDayRemittance(null);
      return { locked: false, remittance: null };
    }
    try {
      const status = await api.remittances.dayStatus(id);
      const locked = !!status?.locked;
      const remittance = status?.remittance || null;
      setDayLocked((prev) => (prev === locked ? prev : locked));
      setDayRemittance((prev) => {
        if (!prev && !remittance) return prev;
        if (
          prev?.id === remittance?.id &&
          prev?.status === remittance?.status &&
          prev?.cashierName === remittance?.cashierName
        ) {
          return prev;
        }
        return remittance;
      });
      return { locked, remittance };
    } catch {
      return { locked: false, remittance: null };
    }
  }, []);

  const flushTicketQueue = useCallback(async () => {
    if (flushingRef.current) {
      const queue = await loadTicketQueue();
      return { flushed: 0, remaining: queue.length };
    }
    flushingRef.current = true;
    setSyncingQueue(true);
    let flushed = 0;
    try {
      const queue = await loadTicketQueue();
      if (!queue.length) {
        setPendingSyncCount(0);
        await flushPrintQueue();
        return { flushed: 0, remaining: 0 };
      }
      const doneIds = new Set();
      const syncedCounts = new Map();
      for (const item of queue) {
        const clientId = item.id || item.localId;
        try {
          const sentCount = Math.max(0, Number(item.printCount || 0));
          const payload = {
            tripId: item.tripId,
            from: item.from,
            to: item.to,
            fare: roundMoney(item.fare),
            baseFare: roundMoney(item.baseFare),
            discountApplied: !!item.discountApplied,
            discountType: item.discountApplied ? item.discountType || null : null,
            baggageFee: roundMoney(item.baggageFee || 0),
            printCount: sentCount,
            printTimes: Array.isArray(item.printTimes) ? item.printTimes : [],
            // Time recorded on the phone when the ticket was issued (accurate even if offline).
            issuedAt: item.issuedAt || undefined,
          };
          if (clientId && !isLocalTicketId(clientId)) {
            payload.id = clientId;
          }
          const created = await api.tickets.create(payload);
          const mapped = mapCreatedTicket(created, {
            discountPercent: item.discountPercent,
            discountType: item.discountType,
            baggageFee: item.baggageFee,
            printCount: item.printCount || created.printCount || 0,
            printTimes: item.printTimes,
          });
          await noteTicketIdUsed(mapped.id);

          // A print may have happened while this ticket was being synced.
          const latest = (await loadTicketQueue()).find((q) => (q.id || q.localId) === clientId);
          let finalCount = mapped.printCount;
          let finalTimes = mapped.printTimes;
          if (latest && Number(latest.printCount || 0) > sentCount) {
            finalCount = Number(latest.printCount);
            finalTimes = Array.isArray(latest.printTimes) ? latest.printTimes : finalTimes;
            await enqueuePrintSync({
              ticketId: mapped.id,
              printCount: finalCount,
              printTimes: finalTimes,
            });
          }

          setTickets((prev) => {
            const withoutLocal = prev.filter(
              (t) => t.id !== item.localId && t.id !== item.id && t.id !== mapped.id,
            );
            return [
              { ...mapped, printCount: finalCount, printTimes: finalTimes, pendingSync: false },
              ...withoutLocal,
            ];
          });
          doneIds.add(clientId);
          syncedCounts.set(clientId, finalCount);
          flushed += 1;
        } catch (err) {
          // Already created on a previous sync attempt — drop from queue.
          if (err?.status === 409 && clientId && !isLocalTicketId(clientId)) {
            setTickets((prev) =>
              prev.map((t) => (t.id === clientId ? { ...t, pendingSync: false } : t)),
            );
            const latest = (await loadTicketQueue()).find((q) => (q.id || q.localId) === clientId);
            if (latest && Number(latest.printCount || 0) > 0) {
              await enqueuePrintSync({
                ticketId: clientId,
                printCount: latest.printCount,
                printTimes: latest.printTimes,
              });
            }
            doneIds.add(clientId);
            flushed += 1;
          }
        }
      }
      // Re-read so tickets/prints recorded while syncing are not lost.
      const fresh = await loadTicketQueue();
      for (const q of fresh) {
        const qid = q.id || q.localId;
        if (syncedCounts.has(qid) && Number(q.printCount || 0) > syncedCounts.get(qid)) {
          await enqueuePrintSync({ ticketId: qid, printCount: q.printCount, printTimes: q.printTimes });
        }
      }
      const next = fresh.filter((q) => !doneIds.has(q.id || q.localId));
      await saveTicketQueue(next);
      setPendingSyncCount(next.length);
      await flushPrintQueue();
      return { flushed, remaining: next.length };
    } finally {
      flushingRef.current = false;
      setSyncingQueue(false);
    }
  }, []);
  const probeConnectivity = useCallback(async () => {
    try {
      const state = await NetInfo.fetch();
      // Only trust an explicit disconnect. Android often reports
      // isInternetReachable as null/false even when the API is reachable.
      if (state.isConnected === false) {
        setIsOffline(true);
        return false;
      }
      await api.health();
      setIsOffline(false);
      return true;
    } catch {
      setIsOffline(true);
      return false;
    }
  }, []);

  const adoptConductor = async (nextConductor) => {
    setInspector(null);
    setCashier(null);
    await AsyncStorage.multiRemove([INSPECTOR_STORAGE_KEY, CASHIER_STORAGE_KEY]);
    setConductor(nextConductor);
    if (!nextConductor?.id) {
      setActiveTrip(null);
      setTickets([]);
      setDayLocked(false);
      setDayRemittance(null);
      return null;
    }
    try {
      await refreshDayLock(nextConductor.id);
      return await syncTripFromServer(nextConductor.id);
    } catch {
      return null;
    }
  };

  const adoptInspector = async (nextInspector) => {
    setCashier(null);
    await AsyncStorage.removeItem(CASHIER_STORAGE_KEY);
    setInspector(nextInspector || null);
    if (nextInspector) {
      await AsyncStorage.setItem(INSPECTOR_STORAGE_KEY, JSON.stringify({ inspector: nextInspector }));
    } else {
      await AsyncStorage.removeItem(INSPECTOR_STORAGE_KEY);
    }
    return nextInspector || null;
  };

  const leaveInspectorMode = async () => {
    if (inspector?.id) {
      try {
        await api.conductorPresence(inspector.id, false);
      } catch {
        // ignore
      }
    }
    setInspector(null);
    await AsyncStorage.removeItem(INSPECTOR_STORAGE_KEY);
  };

  const adoptCashier = async (nextCashier) => {
    setInspector(null);
    await AsyncStorage.removeItem(INSPECTOR_STORAGE_KEY);
    setCashier(nextCashier || null);
    if (nextCashier) {
      await AsyncStorage.setItem(CASHIER_STORAGE_KEY, JSON.stringify({ cashier: nextCashier }));
    } else {
      await AsyncStorage.removeItem(CASHIER_STORAGE_KEY);
    }
    return nextCashier || null;
  };

  const leaveCashierMode = async () => {
    if (cashier?.id) {
      try {
        await api.conductorPresence(cashier.id, false);
      } catch {
        // ignore
      }
    }
    setCashier(null);
    await AsyncStorage.removeItem(CASHIER_STORAGE_KEY);
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [tripRaw, inspectorRaw, cashierRaw] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY),
          AsyncStorage.getItem(INSPECTOR_STORAGE_KEY),
          AsyncStorage.getItem(CASHIER_STORAGE_KEY),
        ]);
        if (!cancelled && tripRaw) {
          const data = JSON.parse(tripRaw);
          if (data.conductor) setConductor(data.conductor);
          if (data.activeTrip) setActiveTrip(data.activeTrip);
          if (Array.isArray(data.tickets)) setTickets(normalizeTickets(data.tickets));
        }
        if (!cancelled && inspectorRaw) {
          const data = JSON.parse(inspectorRaw);
          if (data.inspector) setInspector(data.inspector);
        }
        if (!cancelled && cashierRaw) {
          const data = JSON.parse(cashierRaw);
          if (data.cashier) setCashier(data.cashier);
        }
        if (!cancelled) {
          await refreshQueueCount();
          const pending = await loadPendingReceipt();
          if (pending?.ticket?.id && Number(pending.printCount || 0) <= 0) {
            setPendingReceipt(pending);
          } else if (pending?.ticket?.id) {
            await clearPendingReceipt();
          }
        }
      } catch {
        // Corrupt session — start clean.
      } finally {
        if (!cancelled) setSessionReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshQueueCount]);

  useEffect(() => {
    const wakeAndFlush = async () => {
      // Render free tier can cold-start; retry a few times before staying offline.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await api.health();
          setIsOffline(false);
          const result = await flushTicketQueue();
          // If anything remains (API still waking), try once more shortly.
          if (result?.remaining > 0 && attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, 2500));
            await flushTicketQueue();
          }
          return;
        } catch {
          if (attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, 3000));
          }
        }
      }
      setIsOffline(true);
    };

    const unsub = NetInfo.addEventListener((state) => {
      if (state.isConnected === false) {
        setIsOffline(true);
        return;
      }
      // Phone thinks it has a link — confirm API then push queued tickets to server/admin.
      wakeAndFlush();
    });
    wakeAndFlush();
    return () => unsub();
  }, [flushTicketQueue]);

  // Safety net: if NetInfo missed a reconnect, keep trying while tickets are queued.
  useEffect(() => {
    if (!sessionReady || !conductor?.id) return undefined;
    const timer = setInterval(async () => {
      try {
        const queue = await loadTicketQueue();
        if (!queue.length) return;
        const online = await probeConnectivity();
        if (online) await flushTicketQueue();
      } catch {
        // ignore
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [sessionReady, conductor?.id, probeConnectivity, flushTicketQueue]);

  useEffect(() => {
    if (!sessionReady || !conductor?.id) return undefined;
    let cancelled = false;
    (async () => {
      const online = await probeConnectivity();
      if (!online || cancelled) return;
      try {
        const data = await api.trips.current(conductor.id);
        if (!cancelled) {
          applyServerTrip(data);
          if (data?.trip?.routeId) {
            cacheFareMatrix(data.trip.routeId).catch(() => {});
          }
        }
      } catch {
        // Keep local cache if API is unreachable.
      }
      if (!cancelled) {
        await refreshDayLock(conductor.id);
        await flushTicketQueue();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    sessionReady,
    conductor?.id,
    applyServerTrip,
    cacheFareMatrix,
    flushTicketQueue,
    probeConnectivity,
    refreshDayLock,
  ]);

  useEffect(() => {
    if (!sessionReady || !conductor) return;
    AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ conductor, activeTrip, tickets }),
    );
  }, [activeTrip, tickets, conductor, sessionReady]);

  // Day lock is per Manila business date — clear UI automatically after midnight.
  useEffect(() => {
    if (!sessionReady || !conductor?.id) return undefined;
    const businessDateRef = { current: manilaDateStamp() };

    const onDateRollover = async () => {
      const today = manilaDateStamp();
      if (today === businessDateRef.current) return;
      businessDateRef.current = today;
      setDayLocked(false);
      setDayRemittance(null);
      await refreshDayLock(conductor.id);
    };

    const intervalId = setInterval(() => {
      onDateRollover().catch(() => {});
    }, 30000);

    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') onDateRollover().catch(() => {});
    });

    onDateRollover().catch(() => {});

    return () => {
      clearInterval(intervalId);
      sub.remove();
    };
  }, [sessionReady, conductor?.id, refreshDayLock]);

  useEffect(() => {
    const employeeId = conductor?.id;
    if (!employeeId) return undefined;

    let cancelled = false;
    let timer = null;

    const send = async (online) => {
      try {
        await api.conductorPresence(employeeId, online);
      } catch {
        // Presence is best-effort.
      }
    };

    const startHeartbeat = () => {
      if (timer) return;
      send(true);
      timer = setInterval(() => send(true), HEARTBEAT_MS);
    };

    const stopHeartbeat = (markOffline) => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (markOffline) send(false);
    };

    if (appState.current === 'active') startHeartbeat();

    const onAppState = (next) => {
      if (cancelled) return;
      const wasActive = appState.current === 'active';
      appState.current = next;
      if (next === 'active' && !wasActive) {
        startHeartbeat();
        (async () => {
          const online = await probeConnectivity();
          if (online) {
            await flushTicketQueue();
            // Second pass in case the first request hit a cold API.
            await new Promise((resolve) => setTimeout(resolve, 2000));
            await flushTicketQueue();
          }
        })();
      } else if (next !== 'active' && wasActive) {
        stopHeartbeat(true);
      }
    };

    const sub = AppState.addEventListener('change', onAppState);

    return () => {
      cancelled = true;
      sub.remove();
      stopHeartbeat(true);
    };
  }, [conductor?.id, flushTicketQueue, probeConnectivity]);

  const startTrip = async ({ routeId, busId, onPending }) => {
    if (!conductor?.id) throw new Error('Sign in before starting a trip');
    const online = await probeConnectivity();
    if (!online) throw new Error('Network error. No internet access.');

    const requested = await api.trips.start({
      routeId,
      busId,
      conductorId: conductor.id,
      conductorName: conductor.name,
    });
    onPending?.(requested);

    const waitMs = 2500;
    const timeoutMs = 5 * 60 * 1000;
    const started = Date.now();
    let trip = requested;

    while (trip.status === 'Pending') {
      if (Date.now() - started > timeoutMs) {
        throw new Error('Timed out waiting for admin approval');
      }
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      trip = await api.trips.get(requested.id);
    }

    if (trip.status === 'Rejected') {
      throw new Error('Trip start was rejected by admin.');
    }
    if (trip.status !== 'Active') {
      throw new Error(`Unexpected trip status: ${trip.status}`);
    }

    const normalized = {
      id: trip.id,
      routeId: trip.routeId,
      routeName: trip.routeName,
      busId: trip.busId,
      busPlate: trip.busPlate,
      stops: trip.stops,
      conductorId: trip.conductorId,
      conductorName: trip.conductorName,
    };
    setActiveTrip(normalized);
    setTickets([]);
    await clearTicketQueue();
    setPendingSyncCount(0);
    cacheFareMatrix(normalized.routeId).catch(() => {});
    return normalized;
  };

  const issueTicket = async ({
    from,
    to,
    fare,
    baseFare,
    discountApplied,
    discountType,
    discountPercent,
    baggageFee = 0,
  }) => {
    if (!activeTrip?.id) throw new Error('Start a trip before issuing tickets');
    const baggage = roundMoney(Math.max(0, Number(baggageFee || 0)));
    const online = await probeConnectivity();

    if (!online) {
      const cache = await loadFareCache(activeTrip.routeId);
      const cached = lookupCachedFare(
        cache,
        from,
        to,
        discountApplied ? discountType || 'none' : 'none',
      );
      if (!cached && (baseFare == null || fare == null)) {
        throw new Error('No cached fare for this segment. Connect once to load fares, then try again.');
      }
      const passengerFare = roundMoney(
        fare != null ? Number(fare) - baggage : cached.passengerFare,
      );
      const regular = roundMoney(baseFare ?? cached?.baseFare ?? passengerFare);
      const total = roundMoney(passengerFare + baggage);
      const ticketId = await allocateTicketId(conductor?.id || activeTrip.conductorId, [
        ...tickets.map((t) => t.id),
        ...(await loadTicketQueue()).map((q) => q.id || q.localId),
      ]);
      const issuedAt = new Date().toISOString();
      const ticket = {
        id: ticketId,
        issuedAt,
        printTimes: [],
        from,
        to,
        fare: total,
        baseFare: regular,
        discountApplied: !!discountApplied,
        discountPercent: discountApplied ? discountPercent || 0 : 0,
        discountType: discountApplied ? discountType || null : null,
        baggageFee: baggage,
        printCount: 0,
        time: formatLocalTime(),
        conductor: conductor?.name || activeTrip.conductorName || '—',
        tripId: activeTrip.id,
        routeId: activeTrip.routeId,
        pendingSync: true,
      };
      await enqueueTicket({
        id: ticketId,
        localId: ticketId,
        issuedAt,
        printTimes: [],
        tripId: activeTrip.id,
        from,
        to,
        fare: total,
        baseFare: regular,
        discountApplied: !!discountApplied,
        discountType: discountApplied ? discountType || null : null,
        discountPercent: discountApplied ? discountPercent || 0 : 0,
        baggageFee: baggage,
        printCount: 0,
      });
      setPendingSyncCount((count) => count + 1);
      setTickets((prev) => [ticket, ...prev]);
      return ticket;
    }

    const created = await api.tickets.create({
      tripId: activeTrip.id,
      from,
      to,
      fare: roundMoney(fare),
      baseFare: roundMoney(baseFare ?? Math.max(0, Number(fare) - baggage)),
      discountApplied: !!discountApplied,
      discountType: discountApplied ? discountType || null : null,
      baggageFee: baggage,
    });
    const ticket = mapCreatedTicket(created, {
      discountPercent,
      discountType,
      baggageFee: baggage,
    });
    await noteTicketIdUsed(ticket.id);
    rememberFareLookup(
      activeTrip.routeId,
      from,
      to,
      discountApplied ? discountType : 'none',
      ticket.baseFare,
      roundMoney(Math.max(0, Number(ticket.fare) - Number(ticket.baggageFee || 0))),
    ).catch(() => {});
    setTickets((prev) => [ticket, ...prev]);
    return ticket;
  };

  const rememberPendingReceipt = useCallback(async (ticket, printCount = 0) => {
    if (!ticket?.id) return;
    const payload = { ticket, printCount: Number(printCount) || 0 };
    if (payload.printCount > 0) {
      await clearPendingReceipt();
      setPendingReceipt(null);
      return;
    }
    await savePendingReceipt(payload);
    setPendingReceipt(payload);
  }, []);

  const clearRememberedReceipt = useCallback(async () => {
    await clearPendingReceipt();
    setPendingReceipt(null);
  }, []);

  /**
   * Saves the print count + exact print times on the phone first.
   * - Ticket still waiting to sync: stored on its queue entry, sent with the ticket.
   * - Ticket already on the server: sent now, or queued and sent when internet returns.
   */
  const recordTicketPrint = useCallback(async (ticketId, nextCount, printTimes = []) => {
    const count = Math.max(0, Number(nextCount) || 0);
    const times = Array.isArray(printTimes) ? printTimes : [];
    setTickets((prev) =>
      prev.map((t) =>
        t.id === ticketId ? { ...t, printCount: count, printTimes: times } : t,
      ),
    );
    const inQueue = await updateQueuedPrintCount(ticketId, count, times);
    if (!inQueue && count > 0) {
      await enqueuePrintSync({ ticketId, printCount: count, printTimes: times });
      flushPrintQueue().catch(() => {});
    }
    if (count > 0) {
      await clearPendingReceipt();
      setPendingReceipt(null);
    } else {
      setPendingReceipt((prev) => {
        if (!prev?.ticket || prev.ticket.id !== ticketId) return prev;
        const updated = { ...prev, printCount: count, ticket: { ...prev.ticket, printCount: count } };
        savePendingReceipt(updated);
        return updated;
      });
    }
    return count;
  }, []);

  const endTrip = async ({ onPending } = {}) => {
    if (!activeTrip?.id) return;
    const online = await probeConnectivity();
    if (!online) throw new Error('Network error. No internet access.');
    const queue = await loadTicketQueue();
    if (queue.length) {
      const result = await flushTicketQueue();
      if (result.remaining > 0) {
        throw new Error('Sync offline tickets before ending the trip');
      }
    }

    const requested = await api.trips.end(activeTrip.id);
    onPending?.(requested);

    const waitMs = 2500;
    const timeoutMs = 5 * 60 * 1000;
    const started = Date.now();
    let trip = requested;

    while (trip.status === 'Ending') {
      if (Date.now() - started > timeoutMs) {
        throw new Error('Timed out waiting for admin approval to end trip');
      }
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      trip = await api.trips.get(activeTrip.id);
    }

    if (trip.status === 'Active') {
      throw new Error('Trip end was rejected by admin');
    }
    if (trip.status !== 'Ended') {
      throw new Error(`Unexpected trip status: ${trip.status}`);
    }

    setActiveTrip(null);
    setTickets([]);
    await clearTicketQueue();
    setPendingSyncCount(0);
  };

  const logout = async () => {
    if (activeTrip?.id) {
      throw new Error('Cannot sign out while on an active trip. End the trip first.');
    }
    const queue = await loadTicketQueue();
    if (queue.length) {
      throw new Error('Sync offline tickets before signing out.');
    }
    if (conductor?.id) {
      try {
        await api.conductorPresence(conductor.id, false);
      } catch {
        // ignore
      }
    }
    if (inspector?.id) {
      try {
        await api.conductorPresence(inspector.id, false);
      } catch {
        // ignore
      }
    }
    if (cashier?.id) {
      try {
        await api.conductorPresence(cashier.id, false);
      } catch {
        // ignore
      }
    }
    setConductor(null);
    setInspector(null);
    setCashier(null);
    setDayLocked(false);
    setDayRemittance(null);
    setActiveTrip(null);
    setTickets([]);
    setPendingSyncCount(0);
    await AsyncStorage.multiRemove([STORAGE_KEY, INSPECTOR_STORAGE_KEY, CASHIER_STORAGE_KEY]);
  };

  const totalEarnings = useMemo(
    () => roundMoney(tickets.reduce((sum, t) => sum + Number(t.fare || 0), 0)),
    [tickets],
  );

  return (
    <TripContext.Provider
      value={{
        sessionReady,
        conductor,
        setConductor,
        adoptConductor,
        inspector,
        adoptInspector,
        leaveInspectorMode,
        cashier,
        adoptCashier,
        leaveCashierMode,
        dayLocked,
        dayRemittance,
        refreshDayLock,
        syncTripFromServer,
        activeTrip,
        startTrip,
        tickets,
        issueTicket,
        endTrip,
        logout,
        totalEarnings,
        isOffline,
        pendingSyncCount,
        syncingQueue,
        flushTicketQueue,
        probeConnectivity,
        cacheFareMatrix,
        rememberFareLookup,
        loadFareCache,
        lookupCachedFare,
        pendingReceipt,
        rememberPendingReceipt,
        clearRememberedReceipt,
        recordTicketPrint,
      }}
    >
      {children}
    </TripContext.Provider>
  );
}

export function useTrip() {
  const ctx = useContext(TripContext);
  if (!ctx) throw new Error('useTrip must be used within TripProvider');
  return ctx;
}
