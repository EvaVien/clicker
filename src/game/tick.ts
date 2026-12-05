import Decimal from 'break_infinity.js';
import {
  CRIT_MULT,
  TAP_GOLD,
  RUNE_MIN_BONUS,
  OFFLINE_CAP_MS,
  COMBO_WINDOW_MS,
  COMBO_MAX,
  COMBO_BONUS,
  RUNE_GAP_MIN_MS,
  RUNE_GAP_MAX_MS,
  RUNE_CHAIN_MIN_MS,
  RUNE_CHAIN_MAX_MS,
} from './constants';
import { incomePerSec } from './generators';
import { tapMultiplier, offlineMultiplier, tapIncomeFraction, runeBonusSeconds } from './perks';
import { tapTraitMult, runeTraitMult, offlineTraitMult } from './traits';
import { upgradeTapMult, upgradeRuneMult, upgradeOfflineMult } from './upgrades';
import type { GameState } from './state';

const OFFLINE_GAP_MS = 1000;

export function offlineGain(
  state: GameState,
  now: number
): { awayMs: number; paidMs: number; gain: Decimal } {
  const awayMs = Math.max(0, now - state.lastUpdate);
  const paidMs = Math.min(awayMs, OFFLINE_CAP_MS);
  const mult =
    paidMs > OFFLINE_GAP_MS
      ? offlineMultiplier(state.perks) * offlineTraitMult(state) * upgradeOfflineMult(state)
      : 1;
  return { awayMs, paidMs, gain: incomePerSec(state).mul(paidMs / 1000).mul(mult) };
}

export function tick(state: GameState, now: number): GameState {
  const elapsedMs = Math.min(Math.max(0, now - state.lastUpdate), OFFLINE_CAP_MS);
  const seconds = elapsedMs / 1000;
  const mult =
    elapsedMs > OFFLINE_GAP_MS
      ? offlineMultiplier(state.perks) * offlineTraitMult(state) * upgradeOfflineMult(state)
      : 1;
  const earned = incomePerSec(state).mul(seconds).mul(mult);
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

export function tapGain(state: GameState): Decimal {
  const fromIncome = incomePerSec(state).mul(tapIncomeFraction(state.perks));
  const min = new Decimal(TAP_GOLD);
  const base = fromIncome.gt(min) ? fromIncome : min;
  return base.mul(tapMultiplier(state.perks)).mul(tapTraitMult(state)).mul(upgradeTapMult(state));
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

export function comboMultiplier(count: number): number {
  return 1 + COMBO_BONUS * Math.max(0, count - 1);
}

export function runeBonus(state: GameState): Decimal {
  const fromIncome = incomePerSec(state).mul(runeBonusSeconds(state.perks));
  const min = new Decimal(RUNE_MIN_BONUS);
  const base = fromIncome.gt(min) ? fromIncome : min;
  return base
    .mul(comboMultiplier(state.comboCount ?? 0))
    .mul(runeTraitMult(state))
    .mul(upgradeRuneMult(state));
}

export function collectRune(state: GameState, now: number): GameState {
  const gain = runeBonus(state);
  const lastAt = state.comboLastAt ?? 0;
  const inWindow = lastAt > 0 && now - lastAt < COMBO_WINDOW_MS;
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

export function runeGapFor(state: GameState, now: number): [number, number] {
  const inChain = (state.comboCount ?? 0) >= 1 && now - (state.comboLastAt ?? 0) < COMBO_WINDOW_MS;
  return inChain ? [RUNE_CHAIN_MIN_MS, RUNE_CHAIN_MAX_MS] : [RUNE_GAP_MIN_MS, RUNE_GAP_MAX_MS];
}

export function dropRuneChain(state: GameState): GameState {
  return (state.comboCount ?? 0) > 0 ? { ...state, comboCount: 0 } : state;
}