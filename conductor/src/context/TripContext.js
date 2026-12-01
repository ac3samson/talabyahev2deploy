import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../api';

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
    const baggageFee = Number(ticket.baggageFee || 0);
    const totalFare = Number(ticket.fare || 0);
    const passengerFare = Math.max(0, totalFare - baggageFee);
    const baseFare = Number(ticket.baseFare ?? passengerFare);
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
      time: ticket.time,
      conductor: ticket.conductor,
      tripId: ticket.tripId,
      routeId: ticket.routeId,
    };
  });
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
  const appState = useRef(AppState.currentState);
  const conductorRef = useRef(null);
  conductorRef.current = conductor;

  const applyServerTrip = (data) => {
    if (data?.trip?.status === 'Active') {
      setActiveTrip(normalizeTrip(data.trip));
      setTickets(normalizeTickets(data.tickets));
      return data.trip;
    }
    setActiveTrip(null);
    setTickets([]);
    return null;
  };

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
      // Offline — keep whatever local trip state we already have.
      return null;
    }
  };

  const adoptInspector = async (nextInspector) => {
    // Inspector mode sits on top of an active conductor session — do not clear it.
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
    // Remittance mode sits on top of an active conductor session — do not clear it.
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
          if (Array.isArray(data.tickets)) setTickets(data.tickets);
        }
        if (!cancelled && inspectorRaw) {
          const data = JSON.parse(inspectorRaw);
          if (data.inspector) setInspector(data.inspector);
        }
        if (!cancelled && cashierRaw) {
          const data = JSON.parse(cashierRaw);
          if (data.cashier) setCashier(data.cashier);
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
  }, []);

  // Reconcile with server after local hydrate / login (fixes reinstall desync).
  useEffect(() => {
    if (!sessionReady || !conductor?.id) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const data = await api.trips.current(conductor.id);
        if (!cancelled) applyServerTrip(data);
      } catch {
        // Keep local cache if API is unreachable.
      }
      if (!cancelled) {
        await refreshDayLock(conductor.id);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionReady, conductor?.id]);

  useEffect(() => {
    if (!sessionReady || !conductor) return;
    AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ conductor, activeTrip, tickets }),
    );
  }, [activeTrip, tickets, conductor, sessionReady]);

  // Keep admin "Status" Active for the primary conductor session (inspector overlays it).
  useEffect(() => {
    const employeeId = conductor?.id;
    if (!employeeId) return undefined;

    let cancelled = false;
    let timer = null;

    const send = async (online) => {
      try {
        await api.conductorPresence(employeeId, online);
      } catch {
        // Presence is best-effort; login/ticket flows still work offline-ish.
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
  }, [conductor?.id]);

  const startTrip = async ({ routeId, busId, onPending }) => {
    if (!conductor?.id) throw new Error('Sign in before starting a trip');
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
    const baggage = Math.max(0, Number(baggageFee || 0));
    const created = await api.tickets.create({
      tripId: activeTrip.id,
      from,
      to,
      fare,
      baseFare: baseFare ?? Math.max(0, Number(fare) - baggage),
      discountApplied: !!discountApplied,
      discountType: discountApplied ? discountType || null : null,
      baggageFee: baggage,
    });
    const applied = !!created.discountApplied;
    const savedBaggage = Number(created.baggageFee || baggage);
    const totalAmount = Number(created.fare);
    const passengerAmount = Math.max(0, totalAmount - savedBaggage);
    const regular = Number(created.baseFare ?? passengerAmount);
    const computedPercent =
      applied && regular > 0 ? Math.round((1 - passengerAmount / regular) * 100) : 0;
    const ticket = {
      id: created.id,
      from: created.from,
      to: created.to,
      fare: totalAmount,
      baseFare: created.baseFare ?? passengerAmount,
      discountApplied: applied,
      discountPercent: applied ? (discountPercent ?? computedPercent ?? 20) : 0,
      discountType: applied ? discountType || null : null,
      baggageFee: savedBaggage,
      printCount: Number(created.printCount || 0),
      time: created.time,
      conductor: created.conductor,
      tripId: created.tripId,
      routeId: created.routeId,
    };
    setTickets((prev) => [ticket, ...prev]);
    return ticket;
  };

  const endTrip = async ({ onPending } = {}) => {
    if (!activeTrip?.id) return;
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
  };

  const logout = async () => {
    if (activeTrip?.id) {
      throw new Error('Cannot sign out while on an active trip. End the trip first.');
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
    await AsyncStorage.multiRemove([STORAGE_KEY, INSPECTOR_STORAGE_KEY, CASHIER_STORAGE_KEY]);
  };

  const totalEarnings = useMemo(() => tickets.reduce((sum, t) => sum + Number(t.fare || 0), 0), [tickets]);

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
        isOffline: false,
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
