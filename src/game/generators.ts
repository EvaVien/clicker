import Decimal from 'break_infinity.js';
import { PRICE_GROWTH } from './constants';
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

export function incomePerSec(state: GameState): Decimal {
  let total = new Decimal(0);
  for (const def of GENERATORS) {
    const owned = state.generators[def.id] ?? 0;
    if (owned > 0) total = total.add(new Decimal(def.baseIncome).mul(owned));
  }
  return total;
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