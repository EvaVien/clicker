// Облачный сейв: ключ хранится локально, сам сейв — код CLK1 на воркере clicker-save.
const CLOUD_KEY = 'poeclicker.cloud';
const REV_KEY = 'poeclicker.cloud.rev';
const ENDPOINT = 'https://clicker-save.evavien03.workers.dev/save/';
// Бесплатный KV даёт 1000 записей в сутки на ВЕСЬ аккаунт
export const CLOUD_PUSH_MS = 15 * 60_000;
const TIMEOUT_MS = 8000;
const RETRY_BASE_MS = 1500;
const RETRY_MAX = 3;
const RETRY_CAP_MS = 20_000;

export type CloudError = 'network' | 'conflict' | 'rejected' | 'server' | null;

let lastPushAt = 0;
let lastPushOk = false;
let lastError: CloudError = null;
let lastFingerprint: string | null = null;
let lastCode: string | null = null;
let inFlight: Promise<boolean> | null = null;
let pending: { code: string; fingerprint: string; keepalive: boolean } | null = null;
let conflictBlocked = false;
let remoteRev: number | null = null;

export function isValidKey(key: string): boolean {
  return /^[0-9a-f]{32}$/.test(key);
}

export function cloudKey(): string | null {
  try {
    const key = localStorage.getItem(CLOUD_KEY);
    return key !== null && isValidKey(key) ? key : null;
  } catch {
    return null;
  }
}

function readRev(key: string): number {
  try {
    const n = Number(localStorage.getItem(`${REV_KEY}:${key}`));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

function writeRev(key: string, rev: number): void {
  try {
    localStorage.setItem(`${REV_KEY}:${key}`, String(rev));
  } catch {
    // без ревизии отправка продолжит работать, просто без защиты от перезаписи
  }
}

function resetSyncMemory(): void {
  lastFingerprint = null;
  lastCode = null;
  pending = null;
  conflictBlocked = false;
  remoteRev = null;
}

export function linkCloud(key: string): boolean {
  if (!isValidKey(key)) return false;
  try {
    localStorage.setItem(CLOUD_KEY, key);
    resetSyncMemory();
    return true;
  } catch {
    return false;
  }
}

export function unlinkCloud(): void {
  try {
    const key = localStorage.getItem(CLOUD_KEY);
    if (key !== null) localStorage.removeItem(`${REV_KEY}:${key}`);
    localStorage.removeItem(CLOUD_KEY);
  } catch {
    // localStorage недоступен
  }
  resetSyncMemory();
}

export function enableCloud(): string | null {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return linkCloud(key) ? key : null;
}

async function request(url: string, init?: RequestInit): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function backoffDelay(attempt: number): number {
  const exp = Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** attempt);
  return Math.round(exp * (0.5 + Math.random() * 0.5));
}

async function putOnce(
  key: string,
  code: string,
  keepalive: boolean
): Promise<{ ok: boolean; retry: boolean }> {
  const res = await request(ENDPOINT + key, {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain', 'If-Match': String(readRev(key)) },
    body: code,
    keepalive,
  });
  lastPushAt = Date.now();
  if (res !== null && res.ok) {
    const data = (await res.json().catch(() => null)) as { rev?: number } | null;
    const header = Number(res.headers.get('X-Rev'));
    const rev = data && typeof data.rev === 'number'
      ? data.rev
      : Number.isFinite(header) ? header : null;
    if (rev !== null && rev >= 0) writeRev(key, rev);
    lastPushOk = true;
    lastError = null;
    conflictBlocked = false;
    remoteRev = null;
    return { ok: true, retry: false };
  }
  lastPushOk = false;
  if (res === null) {
    lastError = 'network';
    return { ok: false, retry: true };
  }
  if (res.status === 409) {
    // Ревизию НЕ подменяем: иначе следующая отправка молча затрёт более новую версию.
    lastError = 'conflict';
    conflictBlocked = true;
    const header = Number(res.headers.get('X-Rev'));
    remoteRev = Number.isFinite(header) && header >= 0 ? header : null;
    return { ok: false, retry: false };
  }
  if (res.status >= 500 || res.status === 429) {
    lastError = 'server';
    return { ok: false, retry: true };
  }
  lastError = 'rejected';
  return { ok: false, retry: false };
}

// Одна активная отправка. Новые снимки во время запроса заменяют ожидающий (FND-005).
async function drain(key: string): Promise<boolean> {
  let lastOk = false;
  while (pending !== null) {
    const job = pending;
    pending = null;
    if (job.code === lastCode) { lastOk = true; continue; }
    let ok = false;
    for (let attempt = 0; ; attempt++) {
      const r = await putOnce(key, job.code, job.keepalive);
      if (r.ok) { ok = true; break; }
      if (!r.retry || job.keepalive || attempt >= RETRY_MAX - 1) break;
      await new Promise((resolve) => setTimeout(resolve, backoffDelay(attempt)));
      if (pending !== null) break; // появился более свежий снимок — отправим его
    }
    if (ok) { lastFingerprint = job.fingerprint; lastCode = job.code; }
    lastOk = ok;
    if (conflictBlocked) break;
  }
  return lastOk;
}

export function syncSave(code: string, fingerprint: string, keepalive = false): Promise<boolean> {
  const key = cloudKey();
  if (key === null) return Promise.resolve(false);
  if (conflictBlocked) return Promise.resolve(false);
  if (pending === null && (code === lastCode || fingerprint === lastFingerprint)) {
    return Promise.resolve(true);
  }
  pending = { code, fingerprint, keepalive: keepalive || (pending?.keepalive ?? false) };
  if (inFlight) return inFlight;
  inFlight = drain(key).finally(() => { inFlight = null; });
  return inFlight;
}

// Единая точка входа: раньше pushSave шёл мимо очереди и создавал второй конкурентный PUT.
export function pushSave(code: string, keepalive = false): Promise<boolean> {
  return syncSave(code, code, keepalive);
}

export async function pullSave(key: string): Promise<string | null> {
  if (!isValidKey(key)) return null;
  const res = await request(ENDPOINT + key);
  if (res === null || !res.ok) return null;
  const text = await res.text();
  if (!text.startsWith('CLK1:')) return null;
  const rev = Number(res.headers.get('X-Rev'));
  if (Number.isFinite(rev) && rev >= 0) writeRev(key, rev);
  resetSyncMemory();
  lastError = null;
  return text;
}

export async function deleteCloud(): Promise<boolean> {
  const key = cloudKey();
  if (key === null) return false;
  const res = await request(ENDPOINT + key, {
    method: 'DELETE',
    headers: { 'If-Match': String(readRev(key)) },
  });
  if (res === null) { lastError = 'network'; return false; }
  if (res.status === 409) { lastError = 'conflict'; conflictBlocked = true; return false; }
  if (!res.ok) { lastError = res.status >= 500 ? 'server' : 'rejected'; return false; }
  unlinkCloud();
  return true;
}

export function cloudStatus(): {
  linked: boolean;
  lastPushAt: number;
  lastPushOk: boolean;
  lastError: CloudError;
  conflict: boolean;
  remoteRev: number | null;
} {
  return {
    linked: cloudKey() !== null,
    lastPushAt,
    lastPushOk,
    lastError,
    conflict: conflictBlocked,
    remoteRev,
  };
}