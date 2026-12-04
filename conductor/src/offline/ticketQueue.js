import AsyncStorage from '@react-native-async-storage/async-storage';

const QUEUE_KEY = 'talabyahe_offline_ticket_queue';
const FARE_CACHE_PREFIX = 'talabyahe_fare_cache:';
const TICKET_SEQ_PREFIX = 'talabyahe_next_ticket_seq:';
const PENDING_RECEIPT_KEY = 'talabyahe_pending_receipt';

export function isLocalTicketId(id) {
  return String(id || '').startsWith('LOCAL-');
}

export function isPendingOfflineTicket(ticket) {
  if (!ticket) return false;
  return !!ticket.pendingSync || isLocalTicketId(ticket.id);
}

/** EMP-001 → 1, EMP-010 → 10 (no extra zero padding). */
export function empNumberFromId(employeeId) {
  const match = String(employeeId || '').match(/(\d+)\s*$/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** TKT-1-0001 → { empNum: 1, seq: 1 } */
export function parseConductorTicketId(id) {
  const match = String(id || '').match(/^TKT-(\d+)-(\d+)$/i);
  if (!match) return null;
  return { empNum: Number(match[1]), seq: Number(match[2]) };
}

function ticketSeqKey(empNum) {
  return `${TICKET_SEQ_PREFIX}${empNum}`;
}

export async function noteTicketIdUsed(id) {
  const parsed = parseConductorTicketId(id);
  if (!parsed) return;
  try {
    const key = ticketSeqKey(parsed.empNum);
    const raw = await AsyncStorage.getItem(key);
    const current = Number(raw) || 1;
    if (parsed.seq >= current) {
      await AsyncStorage.setItem(key, String(parsed.seq + 1));
    }
  } catch {
    // ignore
  }
}

/**
 * Allocate TKT-{empNum}-{seq} for this conductor.
 * Sequences are per EMP so offline conductors never collide.
 */
export async function allocateTicketId(employeeId, knownIds = []) {
  const empNum = empNumberFromId(employeeId);
  if (empNum == null) {
    throw new Error('Missing conductor employee id for ticket number');
  }
  const key = ticketSeqKey(empNum);
  let seq = 1;
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw != null && Number.isFinite(Number(raw))) seq = Number(raw);
  } catch {
    // ignore
  }
  for (const id of knownIds) {
    const parsed = parseConductorTicketId(id);
    if (parsed && parsed.empNum === empNum && parsed.seq >= seq) {
      seq = parsed.seq + 1;
    }
  }
  const ticketId = `TKT-${empNum}-${String(seq).padStart(4, '0')}`;
  await AsyncStorage.setItem(key, String(seq + 1));
  return ticketId;
}

export async function loadTicketQueue() {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function saveTicketQueue(queue) {
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(queue || []));
}

export async function enqueueTicket(payload) {
  const queue = await loadTicketQueue();
  queue.push(payload);
  await saveTicketQueue(queue);
  return queue;
}

export async function updateQueuedPrintCount(ticketId, printCount) {
  const queue = await loadTicketQueue();
  let changed = false;
  const next = queue.map((item) => {
    const id = item.id || item.localId;
    if (id !== ticketId) return item;
    changed = true;
    return { ...item, printCount: Number(printCount) || 0 };
  });
  if (changed) await saveTicketQueue(next);
  return next;
}

export async function removeQueuedTicket(ticketId) {
  const queue = await loadTicketQueue();
  const next = queue.filter((item) => (item.id || item.localId) !== ticketId);
  await saveTicketQueue(next);
  return next;
}

export async function clearTicketQueue() {
  await AsyncStorage.removeItem(QUEUE_KEY);
}

export function fareCacheKey(routeId) {
  return `${FARE_CACHE_PREFIX}${routeId}`;
}

export async function loadFareCache(routeId) {
  if (!routeId) return null;
  try {
    const raw = await AsyncStorage.getItem(fareCacheKey(routeId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function saveFareCache(routeId, cache) {
  if (!routeId) return;
  await AsyncStorage.setItem(
    fareCacheKey(routeId),
    JSON.stringify({
      ...cache,
      savedAt: new Date().toISOString(),
    }),
  );
}

export function lookupCachedFare(cache, from, to, discountType = 'none') {
  if (!cache) return null;
  const regularKey = `${from}||${to}`;
  const reverseKey = `${to}||${from}`;
  const regular = cache.regular?.[regularKey] ?? cache.regular?.[reverseKey];
  if (regular == null) return null;

  if (!discountType || discountType === 'none') {
    return { baseFare: Number(regular), passengerFare: Number(regular) };
  }

  const discounted =
    cache.discounted?.[discountType]?.[regularKey] ??
    cache.discounted?.[discountType]?.[reverseKey];
  if (discounted == null) return null;
  return { baseFare: Number(regular), passengerFare: Number(discounted) };
}

/** @deprecated Prefer allocateTicketId — kept for old queued LOCAL- items */
export function makeLocalTicketId() {
  return `LOCAL-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
}

export function formatLocalTime() {
  return new Date()
    .toLocaleTimeString('en-PH', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Manila',
    })
    .replace(/[\u00A0\u202F\u2009\u2007]/g, ' ');
}

export async function loadPendingReceipt() {
  try {
    const raw = await AsyncStorage.getItem(PENDING_RECEIPT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function savePendingReceipt(payload) {
  if (!payload?.ticket?.id) {
    await AsyncStorage.removeItem(PENDING_RECEIPT_KEY);
    return;
  }
  await AsyncStorage.setItem(PENDING_RECEIPT_KEY, JSON.stringify(payload));
}

export async function clearPendingReceipt() {
  await AsyncStorage.removeItem(PENDING_RECEIPT_KEY);
}
