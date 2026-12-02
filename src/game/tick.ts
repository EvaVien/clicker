import Decimal from 'break_infinity.js';
import { CRIT_MULT, TAP_GOLD } from './constants';
import { incomePerSec } from './generators';
import type { GameState } from './state';

// Чистая функция: берёт состояние и текущее время, возвращает новое состояние.
export function tick(state: GameState, now: number): GameState {
  const seconds = Math.max(0, (now - state.lastUpdate) / 1000);
  const earned = incomePerSec(state).mul(seconds);
  return {
    ...state,
    gold: state.gold.add(earned),
    totalAllTime: state.totalAllTime.add(earned),
    lastUpdate: now,
  };
}

export function tap(state: GameState, crit = false): GameState {
  const gain = new Decimal(crit ? TAP_GOLD * CRIT_MULT : TAP_GOLD);
  return {
    ...state,
    gold: state.gold.add(gain),
    totalAllTime: state.totalAllTime.add(gain),
  };
}