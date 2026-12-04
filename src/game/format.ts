import type Decimal from 'break_infinity.js';

export function formatNumber(value: Decimal): string {
  if (value.lt(1e6)) return Math.floor(value.toNumber()).toString();
  return value.toExponential(2).replace('e+', 'e');
}

// Доход в секунду: до 10 с одним знаком после точки (0.1, 2.5), дальше как обычное число
export function formatRate(value: Decimal): string {
  if (value.lt(10)) return value.toNumber().toFixed(1);
  return formatNumber(value);
}

// Длительность для летописи: 2 ч 14 мин, 5 мин, 40 с
export function formatDuration(ms: number): string {
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return h + ' ч ' + m + ' мин';
  if (totalMin > 0) return totalMin + ' мин';
  return Math.floor(ms / 1000) + ' с';
}