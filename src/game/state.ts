import Decimal from 'break_infinity.js';
import { SAVE_VERSION } from './constants';

export interface GameStats {
  taps: number;
  crits: number;
  runes: number;
  playMs: number; // активное время в игре, без оффлайна
}

export interface GameState {
  v: number;
  gold: Decimal;
  generators: Record<string, number>;
  totalAllTime: Decimal;
  totalThisRun: Decimal; // золото за текущий забег, сбрасывается при вознесении
  essence: number; // эссенция, полученная за все вознесения (множитель считается от неё)
  ascensions: number; // сколько раз было вознесение
  perks: Record<string, number>; // уровни перков древа; траты эссенции живут здесь
  upgrades: string[]; // купленные одноразовые улучшения
  comboCount: number; // текущий уровень комбо рун (0 = нет комбо)
  comboLastAt: number; // время последней пойманной руны (мс)
  stats: GameStats;
  achievements: string[]; // id открытых достижений
  lastUpdate: number;
  settings: Record<string, unknown>;
}

export function newState(now: number): GameState {
  return {
    v: SAVE_VERSION,
    gold: new Decimal(0),
    generators: {},
    totalAllTime: new Decimal(0),
    totalThisRun: new Decimal(0),
    essence: 0,
    ascensions: 0,
    perks: {},
    upgrades: [],
    comboCount: 0,
    comboLastAt: 0,
    stats: { taps: 0, crits: 0, runes: 0, playMs: 0 },
    achievements: [],
    lastUpdate: now,
    settings: {},
  };
}