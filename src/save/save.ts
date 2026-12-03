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
      essence: state.essence,
      ascensions: state.ascensions,
      lastUpdate: state.lastUpdate,
      settings: state.settings,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // localStorage недоступен или переполнен: игра работает дальше, просто без сохранения
  }
}

// Приводит сейв любой версии к текущей. Неизвестная версия возвращает null.
function migrate(raw: Record<string, unknown>): Record<string, unknown> | null {
  let data = raw;
  if (data.v === 1) {
    // v1 → v2: добавлены эссенция и счётчик вознесений
    data = { ...data, v: 2, essence: 0, ascensions: 0 };
  }
  return data.v === SAVE_VERSION ? data : null;
}

export function load(now: number): GameState {
  try {
    const text = localStorage.getItem(SAVE_KEY);
    if (text === null) return newState(now);
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) return newState(now);
    const raw = migrate(parsed as Record<string, unknown>);
    if (raw === null) return newState(now);

    const { gold, totalAllTime, lastUpdate, generators, settings, essence, ascensions } = raw;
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
      essence: typeof essence === 'number' ? essence : 0,
      ascensions: typeof ascensions === 'number' ? ascensions : 0,
      lastUpdate,
      settings: (settings ?? {}) as Record<string, unknown>,
    };
  } catch {
    return newState(now);
  }
}