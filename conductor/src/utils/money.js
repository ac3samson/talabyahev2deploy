/** Round currency to 2 decimal places (avoids 21.5999999999). */
export function roundMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** "21.60" — always 2 decimals, no currency symbol. */
export function formatPeso(value) {
  return roundMoney(value).toFixed(2);
}

/** "₱1,234.50" — always 2 decimals with thousands separators. */
export function formatMoney(value) {
  return `₱${roundMoney(value).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
