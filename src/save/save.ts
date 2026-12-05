import Decimal from 'break_infinity.js';
import { SAVE_VERSION } from '../game/constants';
import { ACHIEVEMENTS } from '../game/achievements';
import { PERKS } from '../game/perks';
import { newState, type GameState, type GameStats } from '../game/state';

const SAVE_KEY = 'poeclicker.save';
const CODE_PREFIX = 'CLK1:';

// Потолки: выше — явный мусор, игра до таких чисел не доходит (аудит: дыра в parseBig)
const MAX_BIG = new Decimal('1e100000');
const MAX_COUNT = 1e9;
const MAX_CODE_LENGTH = 100_000;
const BACKUP_SLOTS = 3;
const BACKUP_EVERY_MS = 10 * 60_000;
let lastBackupAt = -BACKUP_EVERY_MS;
let saveLocked = false; // сейв из более новой версии игры: не затираем его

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
    comboCount: state.comboCount ?? 0,
    comboLastAt: state.comboLastAt ?? 0,
    stats: state.stats,
    achievements: state.achievements,
    lastUpdate: state.lastUpdate,
    settings: state.settings,
  });
}

// Копии: раз в 10 минут предыдущий читаемый сейв сдвигается по слотам .bak1 → .bak2 → .bak3
function rotateBackups(): void {
  const now = Date.now();
  if (now - lastBackupAt < BACKUP_EVERY_MS) return;
  lastBackupAt = now;
  const current = localStorage.getItem(SAVE_KEY);
  if (current === null || parseSave(current) === null) return; // битое в копии не нужно
  for (let slot = BACKUP_SLOTS; slot > 1; slot--) {
    const older = localStorage.getItem(`${SAVE_KEY}.bak${slot - 1}`);
    if (older !== null) localStorage.setItem(`${SAVE_KEY}.bak${slot}`, older);
  }
  localStorage.setItem(`${SAVE_KEY}.bak1`, current);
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
      // копии не обязательны: их сбой не должен мешать основному сохранению
    }
    localStorage.setItem(SAVE_KEY, serialize(state));
    saveError = false;
  } catch {
    saveError = true;
  }
}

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
  if (data.v === 6) {
    data = { ...data, v: 7, comboCount: 0, comboLastAt: 0 };
  }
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
    // производное поле: порча не должна стоить игроку всего прогресса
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
    const v =
      typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>).v : null;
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
      // Сейв из более новой версии игры: не затираем его, играть можно, но без записи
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

// Прочитать копию (слот 1 — самая свежая). null, если её нет или она не читается
export function restoreBackup(slot: number): GameState | null {
  try {
    const text = localStorage.getItem(`${SAVE_KEY}.bak${slot}`);
    return text === null ? null : parseSave(text);
  } catch {
    return null;
  }
}

// Что считается «реальным изменением» для облака. Золото и время меняются каждый тик — их не берём.
// Час в конце даёт хотя бы одну отправку в час, чтобы в облаке не застревало старое золото.
export function syncFingerprint(state: GameState): string {
  return JSON.stringify([
    state.generators,
    state.essence,
    state.ascensions,
    state.perks,
    state.comboCount,
    state.achievements,
    state.settings,
    Math.floor(Date.now() / 3_600_000),
  ]);
}