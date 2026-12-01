/** Round currency to 2 decimal places (avoids 21.5999999999). */
export function roundMoney(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatPeso(value) {
  return roundMoney(value).toFixed(2);
}
