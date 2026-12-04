import Decimal from 'break_infinity.js';
import { SAVE_VERSION } from '../game/constants';
import { ACHIEVEMENTS } from '../game/achievements';
import { PERKS } from '../game/perks';
import { newState, type GameState, type GameStats } from '../game/state';

const SAVE_KEY = 'poeclicker.save';
const CODE_PREFIX = 'CLK1:';

function serialize(state: GameState): string {
  return JSON.stringify({
    v: state.v,
    gold: state.gold.toString(),
    generators: state.generators,
    totalAllTime: state.totalAllTime.toString(),
    totalThisRun: state.totalThisRun.toString(),
    essence: state.essence,
    ascensions: state.ascensions,
    perks: state.perks,
    stats: state.stats,
    achievements: state.achievements,
    lastUpdate: state.lastUpdate,
    settings: state.settings,
  });
}

export function save(state: GameState): void {
  try {
    localStorage.setItem(SAVE_KEY, serialize(state));
  } catch {
    // localStorage недоступен или переполнен: игра работает дальше, просто без сохранения
  }
}

// Приводит сейв любой версии к текущей. Неизвестная версия возвращает null.
function migrate(raw: Record<string, unknown>): Record<string, unknown> | null {
  let data = raw;
  if (data.v === 1) {
    data = { ...data, v: 2, essence: 0, ascensions: 0 };
  }
  if (data.v === 2) {
    const total = new Decimal(typeof data.totalAllTime === 'string' ? data.totalAllTime : '0');
    const essence = typeof data.essence === 'number' ? data.essence : 0;
    const run = total.sub(new Decimal(1e8).mul(Math.pow(essence, 3)));
    data = { ...data, v: 3, totalThisRun: (run.gt(0) ? run : new Decimal(0)).toString() };
  }
  if (data.v === 3) {
    data = { ...data, v: 4, stats: { taps: 0, crits: 0, runes: 0, playMs: 0 } };
  }
  if (data.v === 4) {
    data = { ...data, v: 5, achievements: [] };
  }
  if (data.v === 5) {
    data = { ...data, v: 6, perks: {} };
  }
  return data.v === SAVE_VERSION ? data : null;
}

function parseBig(value: unknown): Decimal | null {
  if (typeof value !== 'string') return null;
  const big = new Decimal(value);
  if (Number.isNaN(big.toNumber()) || big.lt(0)) return null;
  return big;
}

function cleanCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
}

function cleanGenerators(value: unknown): Record<string, number> {
  const result: Record<string, number> = {};
  if (typeof value !== 'object' || value === null) return result;
  for (const [id, count] of Object.entries(value)) {
    const n = cleanCount(count);
    if (n > 0) result[id] = n;
  }
  return result;
}

// Принимаем только известные перки и уровни в пределах максимума
function cleanPerks(value: unknown): Record<string, number> {
  const result: Record<string, number> = {};
  if (typeof value !== 'object' || value === null) return result;
  const raw = value as Record<string, unknown>;
  for (const def of PERKS) {
    const n = raw[def.id];
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) {
      result[def.id] = Math.min(def.maxLevel, Math.floor(n));
    }
  }
  return result;
}

function cleanStats(value: unknown): GameStats {
  const raw = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return {
    taps: cleanCount(raw.taps),
    crits: cleanCount(raw.crits),
    runes: cleanCount(raw.runes),
    playMs: typeof raw.playMs === 'number' && Number.isFinite(raw.playMs) && raw.playMs >= 0 ? raw.playMs : 0,
  };
}

function cleanAchievements(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const known = new Set(ACHIEVEMENTS.map((a) => a.id));
  const out: string[] = [];
  for (const v of value) {
    if (typeof v === 'string' && known.has(v) && !out.includes(v)) out.push(v);
  }
  return out;
}

function parseSave(text: string): GameState | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const raw = migrate(parsed as Record<string, unknown>);
    if (raw === null) return null;

    const gold = parseBig(raw.gold);
    const totalAllTime = parseBig(raw.totalAllTime);
    const totalThisRun = parseBig(raw.totalThisRun);
    const lastUpdate = raw.lastUpdate;
    if (!gold || !totalAllTime || !totalThisRun || typeof lastUpdate !== 'number' || !Number.isFinite(lastUpdate)) {
      return null;
    }
    const settings =
      typeof raw.settings === 'object' && raw.settings !== null
        ? (raw.settings as Record<string, unknown>)
        : {};

    return {
      v: SAVE_VERSION,
      gold,
      generators: cleanGenerators(raw.generators),
      totalAllTime,
      totalThisRun,
      essence: cleanCount(raw.essence),
      ascensions: cleanCount(raw.ascensions),
      perks: cleanPerks(raw.perks),
      stats: cleanStats(raw.stats),
      achievements: cleanAchievements(raw.achievements),
      lastUpdate,
      settings,
    };
  } catch {
    return null;
  }
}

export function load(now: number): GameState {
  try {
    const text = localStorage.getItem(SAVE_KEY);
    if (text === null) return newState(now);
    const state = parseSave(text);
    if (state) return state;
    localStorage.setItem(SAVE_KEY + '.backup', text);
    return newState(now);
  } catch {
    return newState(now);
  }
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(code: string): string {
  const binary = atob(code);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function exportCode(state: GameState): string {
  return CODE_PREFIX + toBase64(serialize(state));
}

export function importCode(code: string): GameState | null {
  try {
    const clean = code.replace(/\s+/g, '');
    if (!clean.startsWith(CODE_PREFIX)) return null;
    return parseSave(fromBase64(clean.slice(CODE_PREFIX.length)));
  } catch {
    return null;
  }
}