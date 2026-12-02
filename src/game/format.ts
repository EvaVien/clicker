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