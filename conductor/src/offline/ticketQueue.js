import AsyncStorage from '@react-native-async-storage/async-storage';

const QUEUE_KEY = 'talabyahe_offline_ticket_queue';
const FARE_CACHE_PREFIX = 'talabyahe_fare_cache:';

export function isLocalTicketId(id) {
  return String(id || '').startsWith('LOCAL-');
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

export async function removeQueuedTicket(localId) {
  const queue = await loadTicketQueue();
  const next = queue.filter((item) => item.localId !== localId);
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
