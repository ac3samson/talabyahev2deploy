/** Per-route fare rule helpers and matrix recompute. */

export function roundMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function parseKmFromLabel(label) {
  const match = String(label || '').match(/(\d+(?:\.\d+)?)\s*km/i);
  return match ? Number(match[1]) : null;
}

export function formatStopLabel(km, name = '') {
  const cleaned = String(name || '').trim();
  const value = roundMoney(Number(km));
  // Keep whole numbers without trailing .00 for cleaner labels.
  const kmText = Number.isInteger(value) ? String(value) : String(value);
  return cleaned ? `${kmText} km (${cleaned})` : `${kmText} km`;
}

export function parseStopDetails(stops = []) {
  return (Array.isArray(stops) ? stops : []).map((entry) => {
    if (entry && typeof entry === 'object') {
      const km = Number(entry.km);
      const name = String(entry.name || '').trim();
      return {
        km,
        name,
        label: entry.label || formatStopLabel(km, name),
      };
    }
    const label = String(entry || '').trim();
    const km = parseKmFromLabel(label);
    const nameMatch = label.match(/\(\s*([^)]+?)\s*\)\s*$/);
    return {
      km,
      name: nameMatch ? nameMatch[1].trim() : '',
      label,
    };
  });
}

/**
 * Normalize admin stop payloads into ordered unique labels.
 * Throws an Error with a user-facing message on validation failure.
 */
export function normalizeStopEntries(stops, totalDistance) {
  const total = Number(totalDistance);
  if (!Number.isFinite(total) || total <= 0) {
    throw new Error('Total distance must be greater than 0');
  }

  const raw = Array.isArray(stops) ? stops : [];
  const parsed = raw
    .map((entry) => {
      if (entry && typeof entry === 'object') {
        return {
          km: Number(entry.km),
          name: String(entry.name || '').trim(),
        };
      }
      const label = String(entry || '').trim();
      return {
        km: parseKmFromLabel(label),
        name: (label.match(/\(\s*([^)]+?)\s*\)\s*$/) || [])[1]?.trim() || '',
      };
    })
    .filter((entry) => entry.km != null && Number.isFinite(entry.km));

  if (parsed.length < 2) {
    throw new Error('Add at least two stops (origin and destination)');
  }

  for (const entry of parsed) {
    if (entry.km < 0) {
      throw new Error('Stop kilometers cannot be negative');
    }
    if (entry.km > total) {
      throw new Error(
        `Stop at ${entry.km} km exceeds the total distance of ${total} km`,
      );
    }
  }

  const sorted = [...parsed].sort((a, b) => a.km - b.km);
  for (let i = 1; i < sorted.length; i += 1) {
    if (sorted[i].km === sorted[i - 1].km) {
      throw new Error(`Duplicate stop kilometer: ${sorted[i].km} km`);
    }
  }

  return sorted.map((entry) => ({
    km: entry.km,
    name: entry.name,
    label: formatStopLabel(entry.km, entry.name),
  }));
}

/**
 * First X km = A pesos; each succeeding km = +B pesos.
 * D <= X → A
 * D > X → A + (D - X) * B
 */
export function computeFareFromRule(distanceKm, settings) {
  const distance = Math.abs(Number(distanceKm) || 0);
  const firstKm = Number(settings.firstKm);
  const firstFare = Number(settings.firstFare);
  const succeeding = Number(settings.succeedingPerKm);
  if (![firstKm, firstFare, succeeding].every(Number.isFinite)) {
    throw new Error('Invalid fare settings');
  }
  if (distance <= firstKm) return roundMoney(firstFare);
  return roundMoney(firstFare + (distance - firstKm) * succeeding);
}
