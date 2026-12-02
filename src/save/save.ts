import Decimal from 'break_infinity.js';
import { SAVE_VERSION } from '../game/constants';
import { newState, type GameState } from '../game/state';

const SAVE_KEY = 'poeclicker.save';

export function save(state: GameState): void {
  try {
    const data = {
      v: state.v,
      gold: state.gold.toString(),
      generators: state.generators,
      totalAllTime: state.totalAllTime.toString(),
      lastUpdate: state.lastUpdate,
      settings: state.settings,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // localStorage недоступен или переполнен: игра работает дальше, просто без сохранения
  }
}

// Приводит сейв любой версии к текущей. Пока версия одна, поэтому только проверяем.
function migrate(raw: Record<string, unknown>): Record<string, unknown> | null {
  const { v } = raw;
  if (v === SAVE_VERSION) return raw;
  // Когда появится v2, здесь будет: if (v === 1) { ...преобразовать...; return raw; }
  return null;
}

export function load(now: number): GameState {
  try {
    const text = localStorage.getItem(SAVE_KEY);
    if (text === null) return newState(now);
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) return newState(now);
    const raw = migrate(parsed as Record<string, unknown>);
    if (raw === null) return newState(now);

    const { gold, totalAllTime, lastUpdate, generators, settings } = raw;
    if (
      typeof gold !== 'string' ||
      typeof totalAllTime !== 'string' ||
      typeof lastUpdate !== 'number'
    ) {
      return newState(now);
    }
    return {
      v: SAVE_VERSION,
      gold: new Decimal(gold),
      generators: (generators ?? {}) as Record<string, number>,
      totalAllTime: new Decimal(totalAllTime),
      lastUpdate,
      settings: (settings ?? {}) as Record<string, unknown>,
    };
  } catch {
    return newState(now);
  }
}