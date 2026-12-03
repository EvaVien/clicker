import Decimal from 'break_infinity.js';
import { PRESTIGE_BASE, PRESTIGE_BONUS } from './constants';
import type { GameState } from './state';

// Сколько эссенции положено за всё время при таком totalAllTime (кубический корень)
export function essenceEarnedFor(total: Decimal): number {
  const value = total.div(PRESTIGE_BASE).pow(1 / 3).floor().toNumber();
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

// Сколько эссенции можно получить прямо сейчас, если вознестись
export function pendingEssence(state: GameState): number {
  return Math.max(0, essenceEarnedFor(state.totalAllTime) - state.essence);
}

// При каком totalAllTime станет доступна ещё одна эссенция
export function nextEssenceAt(essence: number): Decimal {
  return new Decimal(PRESTIGE_BASE).mul(Math.pow(essence + 1, 3));
}

export function prestigeMultiplier(essence: number): number {
  return 1 + PRESTIGE_BONUS * essence;
}

// Чистая функция. Сбрасываются золото и генераторы.
// totalAllTime и настройки сохраняются: это "за всё время", оно только растёт.
export function ascend(state: GameState, now: number): GameState {
  const gain = pendingEssence(state);
  if (gain < 1) return state;
  return {
    ...state,
    gold: new Decimal(0),
    generators: {},
    essence: state.essence + gain,
    ascensions: state.ascensions + 1,
    lastUpdate: now,
  };
}