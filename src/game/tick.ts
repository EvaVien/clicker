import Decimal from 'break_infinity.js';
import {
  CRIT_MULT,
  TAP_GOLD,
  TAP_INCOME_FRACTION,
  RUNE_BONUS_SECONDS,
  RUNE_MIN_BONUS,
  OFFLINE_CAP_MS,
} from './constants';
import { incomePerSec } from './generators';
import type { GameState } from './state';

// Оффлайн-итог: сколько тебя не было, сколько из этого оплачивается (кап) и сколько золота.
// Считается ДО тика, чтобы экран «С возвращением» показал ровно то, что начислено.
export function offlineGain(
  state: GameState,
  now: number
): { awayMs: number; paidMs: number; gain: Decimal } {
  const awayMs = Math.max(0, now - state.lastUpdate);
  const paidMs = Math.min(awayMs, OFFLINE_CAP_MS);
  return { awayMs, paidMs, gain: incomePerSec(state).mul(paidMs / 1000) };
}

// Чистая функция: берёт состояние и текущее время, возвращает новое состояние.
export function tick(state: GameState, now: number): GameState {
  // Отсутствие дольше капа не оплачивается: неделя оффлайна не должна давать бесконечное число
  const seconds = Math.min(Math.max(0, now - state.lastUpdate), OFFLINE_CAP_MS) / 1000;
  const earned = incomePerSec(state).mul(seconds);
  // Время в игре считаем только пока вкладка жива: оффлайн-скачок не должен попадать в счётчик
  const playedMs = Math.min(seconds, 0.25) * 1000;
  return {
    ...state,
    gold: state.gold.add(earned),
    totalAllTime: state.totalAllTime.add(earned),
    totalThisRun: state.totalThisRun.add(earned),
    stats: { ...state.stats, playMs: state.stats.playMs + playedMs },
    lastUpdate: now,
  };
}

// Тап даёт долю дохода/с, но не меньше TAP_GOLD
export function tapGain(state: GameState): Decimal {
  const fromIncome = incomePerSec(state).mul(TAP_INCOME_FRACTION);
  const min = new Decimal(TAP_GOLD);
  return fromIncome.gt(min) ? fromIncome : min;
}

export function tap(state: GameState, crit = false): GameState {
  const gain = tapGain(state).mul(crit ? CRIT_MULT : 1);
  return {
    ...state,
    gold: state.gold.add(gain),
    totalAllTime: state.totalAllTime.add(gain),
    totalThisRun: state.totalThisRun.add(gain),
    stats: {
      ...state.stats,
      taps: state.stats.taps + 1,
      crits: state.stats.crits + (crit ? 1 : 0),
    },
  };
}

// Бонус блуждающей руны: секунды дохода, но не меньше минимума (работает и в начале игры)
export function runeBonus(state: GameState): Decimal {
  const fromIncome = incomePerSec(state).mul(RUNE_BONUS_SECONDS);
  const min = new Decimal(RUNE_MIN_BONUS);
  return fromIncome.gt(min) ? fromIncome : min;
}

export function collectRune(state: GameState): GameState {
  const gain = runeBonus(state);
  return {
    ...state,
    gold: state.gold.add(gain),
    totalAllTime: state.totalAllTime.add(gain),
    totalThisRun: state.totalThisRun.add(gain),
    stats: { ...state.stats, runes: state.stats.runes + 1 },
  };
}