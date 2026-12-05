import Decimal from 'break_infinity.js';
import { MILESTONES, MILESTONE_STEP, PRICE_GROWTH, REVEAL_FRACTION } from './constants';
import { prestigeMultiplier } from './prestige';
import { achievementMultiplier } from './achievements';
import type { GameState } from './state';

export interface GeneratorDef {
  id: string;
  name: string;
  baseCost: number; // цена первой покупки
  baseIncome: number; // золото в секунду с одного такого генератора
}

// Названия и цифры стартовые: баланс подбирается руками на реальном устройстве
export const GENERATORS: GeneratorDef[] = [
  { id: 'exile', name: 'Изгнанник', baseCost: 15, baseIncome: 0.1 },
  { id: 'digger', name: 'Старатель', baseCost: 100, baseIncome: 1 },
  { id: 'altar', name: 'Алтарь', baseCost: 1100, baseIncome: 8 },
  { id: 'forge', name: 'Кузница', baseCost: 12000, baseIncome: 47 },
  { id: 'vault', name: 'Хранилище', baseCost: 130000, baseIncome: 260 },
  { id: 'circle', name: 'Рунный круг', baseCost: 1_400_000, baseIncome: 1400 },
  { id: 'bastion', name: 'Бастион', baseCost: 20_000_000, baseIncome: 7800 },
  { id: 'obelisk', name: 'Обелиск', baseCost: 330_000_000, baseIncome: 44_000 },
  { id: 'rift', name: 'Разлом', baseCost: 5_100_000_000, baseIncome: 260_000 },
  { id: 'abyss', name: 'Бездна', baseCost: 75_000_000_000, baseIncome: 1_600_000 },
  { id: 'necropolis', name: 'Некрополь', baseCost: 1_100_000_000_000, baseIncome: 10_000_000 },
  { id: 'heart', name: 'Сердце пепла', baseCost: 16_500_000_000_000, baseIncome: 62_000_000 },
];

function getDef(id: string): GeneratorDef {
  const def = GENERATORS.find((item) => item.id === id);
  if (!def) throw new Error('unknown generator: ' + id);
  return def;
}

// Некоторые методы big-number возвращают то число, то Decimal: приводим к обычному числу
function asNumber(value: number | Decimal): number {
  return typeof value === 'number' ? value : value.toNumber();
}

// Цена следующей покупки: base × 1.15^n, где n это сколько уже куплено именно этого генератора.
// Округляем вверх до целого золота, чтобы цена на экране совпадала со списанной.
export function price(id: string, owned: number): Decimal {
  const def = getDef(id);
  return new Decimal(def.baseCost).mul(new Decimal(PRICE_GROWTH).pow(owned)).ceil();
}

// Цена count штук подряд: сумма геометрической прогрессии
// base · r^owned · (r^count − 1) / (r − 1), округление вверх один раз на всю сумму.
export function bulkPrice(id: string, owned: number, count: number): Decimal {
  if (count <= 1) return price(id, owned);
  const def = getDef(id);
  const growth = new Decimal(PRICE_GROWTH);
  const first = new Decimal(def.baseCost).mul(growth.pow(owned));
  return first.mul(growth.pow(count).sub(1)).div(PRICE_GROWTH - 1).ceil();
}

// Сколько штук можно купить на всё имеющееся золото (0, если не хватает даже на одну)
export function maxAffordable(state: GameState, id: string): number {
  const owned = state.generators[id] ?? 0;
  if (state.gold.lt(price(id, owned))) return 0;

  // Решаем формулу суммы относительно count, потом проверяем соседние значения
  const first = new Decimal(getDef(id).baseCost).mul(new Decimal(PRICE_GROWTH).pow(owned));
  const ratio = state.gold.mul(PRICE_GROWTH - 1).div(first).add(1);
  let count = Math.max(1, Math.floor(asNumber(ratio.log10()) / Math.log10(PRICE_GROWTH)));
  for (let i = 0; i < 4 && count > 1 && state.gold.lt(bulkPrice(id, owned, count)); i++) count--;
  for (let i = 0; i < 4 && state.gold.gte(bulkPrice(id, owned, count + 1)); i++) count++;
  return count;
}

// Режим покупки: сколько штук за один тап
export type BuyMode = 1 | 10 | 100 | 'max';
const BUY_MODES: BuyMode[] = [1, 10, 100, 'max'];

export function getBuyMode(state: GameState): BuyMode {
  const value = state.settings.buyMode;
  return value === 10 || value === 100 || value === 'max' ? value : 1;
}

export function nextBuyMode(mode: BuyMode): BuyMode {
  return BUY_MODES[(BUY_MODES.indexOf(mode) + 1) % BUY_MODES.length] ?? 1;
}

// Сколько штук покупает тап в этом режиме (для "Макс" не меньше одной, чтобы показать цену)
export function purchaseCount(state: GameState, id: string, mode: BuyMode): number {
  return mode === 'max' ? Math.max(1, maxAffordable(state, id)) : mode;
}

export interface MilestoneInfo {
  multiplier: number; // во сколько раз доход увеличен уже достигнутыми вехами
  next: number; // следующая веха: после 200 каждые 100, без предела
  fraction: number; // 0..1: как далеко до следующей вехи
}

export function milestoneInfo(owned: number): MilestoneInfo {
  let multiplier = 1;
  let prev = 0;
  for (const milestone of MILESTONES) {
    if (owned < milestone) {
      return { multiplier, next: milestone, fraction: (owned - prev) / (milestone - prev) };
    }
    multiplier *= 2;
    prev = milestone;
  }
  // После 200 — каждые 100 штук: 300, 400, 500… каждая такая веха снова удваивает доход.
  // Считаем сразу формулой, без цикла: работает и для очень больших чисел.
  const extra = Math.floor((owned - prev) / MILESTONE_STEP);
  multiplier *= Math.pow(2, extra);
  prev += extra * MILESTONE_STEP;
  const next = prev + MILESTONE_STEP;
  return { multiplier, next, fraction: (owned - prev) / MILESTONE_STEP };
}

// Доход одного генератора с учётом вех
export function unitIncome(id: string, owned: number): Decimal {
  return new Decimal(getDef(id).baseIncome).mul(milestoneInfo(owned).multiplier);
}

export function incomePerSec(state: GameState): Decimal {
  let total = new Decimal(0);
  for (const def of GENERATORS) {
    const owned = state.generators[def.id] ?? 0;
    if (owned > 0) total = total.add(unitIncome(def.id, owned).mul(owned));
  }
  return total.mul(prestigeMultiplier(state.essence)).mul(achievementMultiplier(state.achievements.length));
}

// Открыта ли строка: первый генератор всегда, остальные когда куплены или собрана часть их цены.
// totalAllTime только растёт, поэтому открытая строка обратно не закрывается.
export function isRevealed(state: GameState, id: string): boolean {
  if (id === GENERATORS[0]?.id) return true;
  if ((state.generators[id] ?? 0) > 0) return true;
  return state.totalAllTime.gte(getDef(id).baseCost * REVEAL_FRACTION);
}

// Чистая функция: не хватает золота, возвращается то же состояние без изменений.
// totalAllTime не меняется: траты его не уменьшают.
export function buyMany(state: GameState, id: string, mode: BuyMode): GameState {
  const owned = state.generators[id] ?? 0;
  const count = purchaseCount(state, id, mode);
  const cost = bulkPrice(id, owned, count);
  if (state.gold.lt(cost)) return state;
  return {
    ...state,
    gold: state.gold.sub(cost),
    generators: { ...state.generators, [id]: owned + count },
  };
}

export function buy(state: GameState, id: string): GameState {
  return buyMany(state, id, 1);
}