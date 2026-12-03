import Decimal from 'break_infinity.js';
import { MILESTONES, PRICE_GROWTH, REVEAL_FRACTION } from './constants';
import type { GameState } from './state';
import { prestigeMultiplier } from './prestige';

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
];

function getDef(id: string): GeneratorDef {
  const def = GENERATORS.find((item) => item.id === id);
  if (!def) throw new Error('unknown generator: ' + id);
  return def;
}

// Цена следующей покупки: base × 1.15^n, где n это сколько уже куплено именно этого генератора.
// Округляем вверх до целого золота, чтобы цена на экране совпадала со списанной.
export function price(id: string, owned: number): Decimal {
  const def = getDef(id);
  return new Decimal(def.baseCost).mul(new Decimal(PRICE_GROWTH).pow(owned)).ceil();
}

export interface MilestoneInfo {
  multiplier: number; // во сколько раз доход увеличен уже достигнутыми вехами
  next: number | null; // следующая веха или null, если все пройдены
  fraction: number; // 0..1: как далеко до следующей вехи
}

export function milestoneInfo(owned: number): MilestoneInfo {
  let multiplier = 1;
  let prev = 0;
  let next: number | null = null;
  for (const milestone of MILESTONES) {
    if (owned >= milestone) {
      multiplier *= 2;
      prev = milestone;
    } else {
      next = milestone;
      break;
    }
  }
  const fraction = next === null ? 1 : (owned - prev) / (next - prev);
  return { multiplier, next, fraction };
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
    return total.mul(prestigeMultiplier(state.essence));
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
export function buy(state: GameState, id: string): GameState {
  const owned = state.generators[id] ?? 0;
  const cost = price(id, owned);
  if (state.gold.lt(cost)) return state;
  return {
    ...state,
    gold: state.gold.sub(cost),
    generators: { ...state.generators, [id]: owned + 1 },
  };
}