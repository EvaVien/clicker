import Decimal from 'break_infinity.js';
import { SAVE_VERSION } from '../game/constants';
import { ACHIEVEMENTS } from '../game/achievements';
import { PERKS } from '../game/perks';
import { UPGRADES } from '../game/upgrades';
import { newState, type GameState, type GameStats } from '../game/state';

const SAVE_KEY = 'poeclicker.save';
const CODE_PREFIX = 'CLK1:';

const MAX_BIG = new Decimal('1e100000');
const MAX_COUNT = 1e9;
const MAX_CODE_LENGTH = 100_000;
const BACKUP_SLOTS = 3;
const BACKUP_EVERY_MS = 10 * 60_000;
let lastBackupAt = -BACKUP_EVERY_MS;
let saveLocked = false;

export let saveError = false;

export function clearSaveError(): void {
  saveError = false;
}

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
    upgrades: state.upgrades,
    comboCount: state.comboCount ?? 0,
    comboLastAt: state.comboLastAt ?? 0,
    stats: state.stats,
    achievements: state.achievements,
    lastUpdate: state.lastUpdate,
    settings: state.settings,
  });
}

export function forceBackup(): void {
  lastBackupAt = Date.now();
  try {
    const current = localStorage.getItem(SAVE_KEY);
    if (current === null || parseSave(current) === null) return;
    for (let slot = BACKUP_SLOTS; slot > 1; slot--) {
      const older = localStorage.getItem(`${SAVE_KEY}.bak${slot - 1}`);
      if (older !== null) localStorage.setItem(`${SAVE_KEY}.bak${slot}`, older);
    }
    localStorage.setItem(`${SAVE_KEY}.bak1`, current);
  } catch {
    // копии не обязательны
  }
}

function rotateBackups(): void {
  if (Date.now() - lastBackupAt < BACKUP_EVERY_MS) return;
  forceBackup();
}

export function save(state: GameState): void {
  if (saveLocked) {
    saveError = true;
    return;
  }
  try {
    try {
      rotateBackups();
    } catch {
      // копии не обязательны
    }
    localStorage.setItem(SAVE_KEY, serialize(state));
    saveError = false;
  } catch {
    saveError = true;
  }
}

function migrate(raw: Record<string, unknown>): Record<string, unknown> | null {
  let data = raw;
  if (data.v === 1) data = { ...data, v: 2, essence: 0, ascensions: 0 };
  if (data.v === 2) {
    const total = new Decimal(typeof data.totalAllTime === 'string' ? data.totalAllTime : '0');
    const essence = typeof data.essence === 'number' ? data.essence : 0;
    const run = total.sub(new Decimal(1e8).mul(Math.pow(essence, 3)));
    data = { ...data, v: 3, totalThisRun: (run.gt(0) ? run : new Decimal(0)).toString() };
  }
  if (data.v === 3) data = { ...data, v: 4, stats: { taps: 0, crits: 0, runes: 0, playMs: 0 } };
  if (data.v === 4) data = { ...data, v: 5, achievements: [] };
  if (data.v === 5) data = { ...data, v: 6, perks: {} };
  if (data.v === 6) data = { ...data, v: 7, comboCount: 0, comboLastAt: 0 };
  if (data.v === 7) data = { ...data, v: 8, upgrades: [] };
  return data.v === SAVE_VERSION ? data : null;
}

function parseBig(value: unknown): Decimal | null {
  if (typeof value !== 'string' || value.length > 64) return null;
  const big = new Decimal(value);
  if (Number.isNaN(big.toNumber()) || big.lt(0) || big.gt(MAX_BIG)) return null;
  return big;
}

function cleanCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? Math.min(MAX_COUNT, Math.floor(value))
    : 0;
}

const GENERATOR_ID = /^[A-Za-z0-9_-]{1,40}$/;
function cleanGenerators(value: unknown): Record<string, number> {
  const result: Record<string, number> = {};
  if (typeof value !== 'object' || value === null) return result;
  for (const [id, count] of Object.entries(value).slice(0, 128)) {
    const n = cleanCount(count);
    if (n > 0 && GENERATOR_ID.test(id)) result[id] = n;
  }
  return result;
}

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

function cleanUpgrades(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const known = new Set(UPGRADES.map((u) => u.id));
  const out: string[] = [];
  for (const v of value) {
    if (typeof v === 'string' && known.has(v) && !out.includes(v)) out.push(v);
  }
  return out;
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
    const totalThisRun = parseBig(raw.totalThisRun) ?? new Decimal(0);
    const lastUpdate = raw.lastUpdate;
    if (!gold || !totalAllTime || typeof lastUpdate !== 'number' || !Number.isFinite(lastUpdate)) {
      return null;
    }
    const rawSettings =
      typeof raw.settings === 'object' && raw.settings !== null
        ? (raw.settings as Record<string, unknown>)
        : {};
    const settings = JSON.stringify(rawSettings).length <= 4000 ? rawSettings : {};
    return {
      v: SAVE_VERSION,
      gold,
      generators: cleanGenerators(raw.generators),
      totalAllTime,
      totalThisRun,
      essence: cleanCount(raw.essence),
      ascensions: cleanCount(raw.ascensions),
      perks: cleanPerks(raw.perks),
      upgrades: cleanUpgrades(raw.upgrades),
      comboCount: cleanCount(raw.comboCount),
      comboLastAt: typeof raw.comboLastAt === 'number' && Number.isFinite(raw.comboLastAt) ? raw.comboLastAt : 0,
      stats: cleanStats(raw.stats),
      achievements: cleanAchievements(raw.achievements),
      lastUpdate,
      settings,
    };
  } catch {
    return null;
  }
}

function peekVersion(text: string): number | null {
  try {
    const parsed: unknown = JSON.parse(text);
    const v = typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>).v : null;
    return typeof v === 'number' ? v : null;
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
    const version = peekVersion(text);
    if (version !== null && version > SAVE_VERSION) {
      saveLocked = true;
      saveError = true;
      localStorage.setItem(SAVE_KEY + '.future', text);
      return newState(now);
    }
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
    if (clean.length > MAX_CODE_LENGTH) return null;
    if (!clean.startsWith(CODE_PREFIX)) return null;
    return parseSave(fromBase64(clean.slice(CODE_PREFIX.length)));
  } catch {
    return null;
  }
}

export function restoreBackup(slot: number): GameState | null {
  try {
    const text = localStorage.getItem(`${SAVE_KEY}.bak${slot}`);
    return text === null ? null : parseSave(text);
  } catch {
    return null;
  }
}

// Каноническая сериализация: порядок ключей не влияет на отпечаток (FND-004).
function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  const obj = value as Record<string, unknown>;
  return '{' + Object.keys(obj).sort()
    .map((k) => JSON.stringify(k) + ':' + canonical(obj[k]))
    .join(',') + '}';
}

// В отпечаток входят все сохраняемые поля прогресса, включая золото и статистику.
// Не входят: v (константа схемы) и lastUpdate (метка времени, не прогресс).
export function syncFingerprint(state: GameState): string {
  return canonical({
    gold: state.gold.toString(),
    totalAllTime: state.totalAllTime.toString(),
    totalThisRun: state.totalThisRun.toString(),
    generators: state.generators,
    essence: state.essence,
    ascensions: state.ascensions,
    perks: state.perks,
    upgrades: [...state.upgrades].sort(),
    comboCount: state.comboCount,
    comboLastAt: state.comboLastAt,
    stats: state.stats,
    achievements: [...state.achievements].sort(),
    settings: state.settings,
  });
}