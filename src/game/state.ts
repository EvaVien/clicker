import Decimal from 'break_infinity.js';
import { SAVE_VERSION } from './constants';

export interface GameState {
  v: number;
  gold: Decimal;
  generators: Record<string, number>;
  totalAllTime: Decimal;
  lastUpdate: number;
  settings: Record<string, unknown>;
}

export function newState(now: number): GameState {
  return {
    v: SAVE_VERSION,
    gold: new Decimal(0),
    generators: {},
    totalAllTime: new Decimal(0),
    lastUpdate: now,
    settings: {},
  };
}