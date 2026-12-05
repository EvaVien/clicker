import Decimal from 'break_infinity.js';
import { CRIT_MULT, TAP_GOLD, RUNE_MIN_BONUS, OFFLINE_CAP_MS, COMBO_WINDOW_MS, COMBO_MAX, COMBO_BONUS, RUNE_GAP_MIN_MS, RUNE_GAP_MAX_MS, RUNE_CHAIN_MIN_MS, RUNE_CHAIN_MAX_MS } from './constants';
import { incomePerSec } from './generators';
import { tapMultiplier, offlineMultiplier, tapIncomeFraction, runeBonusSeconds } from './perks';
import type { GameState } from './state';


// Пауза длиннее секунды считается оффлайном и получает множитель перка.
// Обычные тики по 100 мс этот порог не проходят — доход в игре не меняется.
const OFFLINE_GAP_MS = 1000;

// Оффлайн-итог: сколько тебя не было, сколько из этого оплачивается (кап) и сколько золота.
// Считается ДО тика, чтобы экран «С возвращением» показал ровно то, что начислено.
export function offlineGain(
  state: GameState,
  now: number
): { awayMs: number; paidMs: number; gain: Decimal } {
  const awayMs = Math.max(0, now - state.lastUpdate);
  const paidMs = Math.min(awayMs, OFFLINE_CAP_MS);
  const mult = paidMs > OFFLINE_GAP_MS ? offlineMultiplier(state.perks) : 1;
  return { awayMs, paidMs, gain: incomePerSec(state).mul(paidMs / 1000).mul(mult) };
}

// Чистая функция: берёт состояние и текущее время, возвращает новое состояние.
export function tick(state: GameState, now: number): GameState {
  // Отсутствие дольше капа не оплачивается: неделя оффлайна не должна давать бесконечное число
  const elapsedMs = Math.min(Math.max(0, now - state.lastUpdate), OFFLINE_CAP_MS);
  const seconds = elapsedMs / 1000;
  const mult = elapsedMs > OFFLINE_GAP_MS ? offlineMultiplier(state.perks) : 1;
  const earned = incomePerSec(state).mul(seconds).mul(mult);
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

// Тап даёт долю дохода/с (перк «Голос круга» её растит), но не меньше TAP_GOLD,
// затем перк «Печать жара» умножает весь результат
export function tapGain(state: GameState): Decimal {
  const fromIncome = incomePerSec(state).mul(tapIncomeFraction(state.perks));
  const min = new Decimal(TAP_GOLD);
  const base = fromIncome.gt(min) ? fromIncome : min;
  return base.mul(tapMultiplier(state.perks));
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

// Бонус блуждающей руны: секунды дохода (перк «Чутьё на руны» их растит), но не меньше минимума
export function runeBonus(state: GameState): Decimal {
  const fromIncome = incomePerSec(state).mul(runeBonusSeconds(state.perks));
  const min = new Decimal(RUNE_MIN_BONUS);
  const base = fromIncome.gt(min) ? fromIncome : min;
  return base.mul(comboMultiplier(state.comboCount ?? 0));
}

// Множитель комбо рун: ×1 при 0-1, ×1.25 при 2, ×1.5 при 3, ×1.75 при 4, ×2 при 5
export function comboMultiplier(count: number): number {
  return 1 + COMBO_BONUS * Math.max(0, count - 1);
}

// Интервал до следующей руны: в активной цепочке комбо — 10–20 с, иначе редкие 75–150 с
export function runeGapFor(state: GameState, now: number): [number, number] {
  const inChain =
    (state.comboCount ?? 0) >= 1 && now - (state.comboLastAt ?? 0) < COMBO_WINDOW_MS;
  return inChain ? [RUNE_CHAIN_MIN_MS, RUNE_CHAIN_MAX_MS] : [RUNE_GAP_MIN_MS, RUNE_GAP_MAX_MS];
}

// Пропуск руны сбрасывает цепочку — каждая следующая руна снова редкая
export function dropRuneChain(state: GameState): GameState {
  return (state.comboCount ?? 0) > 0 ? { ...state, comboCount: 0 } : state;
}

export function collectRune(state: GameState, now: number): GameState {
  const gain = runeBonus(state);
  const lastAt = state.comboLastAt ?? 0;
  const inWindow = lastAt > 0 && (now - lastAt) < COMBO_WINDOW_MS;
  const newCount = inWindow ? (state.comboCount ?? 0) + 1 : 1;
  return {
    ...state,
    gold: state.gold.add(gain),
    totalAllTime: state.totalAllTime.add(gain),
    totalThisRun: state.totalThisRun.add(gain),
    stats: { ...state.stats, runes: state.stats.runes + 1 },
    comboCount: Math.min(COMBO_MAX, newCount),
    comboLastAt: now,
  };
}