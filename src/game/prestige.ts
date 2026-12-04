import Decimal from 'break_infinity.js';
import { PRESTIGE_BASE, PRESTIGE_GAIN, PRESTIGE_BONUS } from './constants';
import { startGold } from './perks';
import type { GameState } from './state';

// Сколько эссенции даёт забег с таким totalThisRun (квадратный корень)
export function essenceEarnedFor(runTotal: Decimal): number {
  const value = runTotal.div(PRESTIGE_BASE).sqrt().mul(PRESTIGE_GAIN).floor().toNumber();
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

// Сколько эссенции можно получить прямо сейчас, если вознестись
export function pendingEssence(state: GameState): number {
  return essenceEarnedFor(state.totalThisRun);
}

// При каком totalThisRun за забег будет положено count эссенции
export function nextEssenceAt(count: number): Decimal {
  return new Decimal(PRESTIGE_BASE).mul(Math.pow(count / PRESTIGE_GAIN, 2));
}

// Множитель считается от ВСЕЙ заработанной эссенции: траты в древе его не уменьшают
export function prestigeMultiplier(essence: number): number {
  return 1 + PRESTIGE_BONUS * essence;
}

// Чистая функция. Сбрасываются золото, генераторы и забег.
// totalAllTime, эссенция, перки и настройки сохраняются.
// Перк «Наследие пепла» даёт стартовое золото — это дар, в забег он не засчитывается.
export function ascend(state: GameState, now: number): GameState {
  const gain = pendingEssence(state);
  if (gain < 1) return state;
  return {
    ...state,
    gold: new Decimal(startGold(state.perks)),
    generators: {},
    totalThisRun: new Decimal(0),
    essence: state.essence + gain,
    ascensions: state.ascensions + 1,
    lastUpdate: now,
  };
}