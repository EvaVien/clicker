import Decimal from 'break_infinity.js';
import { SAVE_VERSION } from './constants';

export interface GameState {
  v: number;
  gold: Decimal;
  generators: Record<string, number>;
  totalAllTime: Decimal;
  totalThisRun: Decimal; // золото за текущий забег, сбрасывается при вознесении
  essence: number; // эссенция, полученная за все вознесения
  ascensions: number; // сколько раз было вознесение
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
    lastUpdate: now,
    settings: {},
  };
}