import Decimal from 'break_infinity.js';

// Суффиксы латиницей: готический шрифт главного числа не содержит кириллицы
const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];

// Некоторые методы big-number возвращают то число, то Decimal
function asNumber(value: number | Decimal): number {
  return typeof value === 'number' ? value : value.toNumber();
}

// 231336 → "231 336": группы по три читаются заметно быстрее
function groupThousands(value: number): string {
  return Math.floor(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function scientific(value: Decimal): string {
  return value.toExponential(2).replace('e+', 'e');
}

// До миллиона — с разделителями, дальше — короткий суффикс: 1.49M, 23.4M, 231M
export function formatNumber(value: Decimal): string {
  if (value.lt(1e6)) return groupThousands(value.toNumber());
  let tier = Math.floor(asNumber(value.log10()) / 3);
  if (tier >= SUFFIXES.length) return scientific(value);
  let mantissa = value.div(new Decimal(1000).pow(tier)).toNumber();
  if (mantissa >= 999.5) {
    tier += 1;
    mantissa /= 1000;
  }
  if (tier >= SUFFIXES.length) return scientific(value);
  const digits = mantissa < 10 ? 2 : mantissa < 100 ? 1 : 0;
  return mantissa.toFixed(digits) + (SUFFIXES[tier] ?? '');
}

// Доход в секунду: до 10 с одним знаком после точки (0.1, 2.5), дальше как обычное число
export function formatRate(value: Decimal): string {
  if (value.lt(10)) return value.toNumber().toFixed(1);
  return formatNumber(value);
}

// Длительность: 40 с, 5 мин, 2 ч 14 мин, 3 д 4 ч
export function formatDuration(ms: number): string {
  const totalMin = Math.floor(ms / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h >= 24) return Math.floor(h / 24) + ' д ' + (h % 24) + ' ч';
  if (h > 0) return h + ' ч ' + m + ' мин';
  if (totalMin > 0) return totalMin + ' мин';
  return Math.floor(ms / 1000) + ' с';
}