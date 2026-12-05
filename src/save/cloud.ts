// Облачный сейв: ключ хранится локально, сам сейв — код CLK1 на воркере clicker-save.
const CLOUD_KEY = 'poeclicker.cloud';
// Адрес отдельного воркера (код в worker/save.js). Имя clicker-save задано в Cloudflare.
const ENDPOINT = 'https://clicker-save.evavien03.workers.dev/save/';
export const CLOUD_PUSH_MS = 5 * 60_000; // раз в 5 минут: ~288 записей в день из 1000 бесплатных
const TIMEOUT_MS = 8000;

let lastPushAt = 0;
let lastPushOk = false;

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

export function linkCloud(key: string): boolean {
  if (!isValidKey(key)) return false;
  try {
    localStorage.setItem(CLOUD_KEY, key);
    return true;
  } catch {
    return false;
  }
}

export function unlinkCloud(): void {
  try {
    localStorage.removeItem(CLOUD_KEY);
  } catch {
    // localStorage недоступен — ничего страшного
  }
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
    return null; // сеть упала — игра продолжает работать без облака
  } finally {
    clearTimeout(timer);
  }
}

export async function pushSave(code: string, keepalive = false): Promise<boolean> {
  const key = cloudKey();
  if (key === null) return false;
  const res = await request(ENDPOINT + key, {
    method: 'PUT',
    headers: { 'Content-Type': 'text/plain' },
    body: code,
    keepalive,
  });
  lastPushAt = Date.now();
  lastPushOk = res !== null && res.ok;
  return lastPushOk;
}

export async function pullSave(key: string): Promise<string | null> {
  if (!isValidKey(key)) return null;
  const res = await request(ENDPOINT + key);
  if (res === null || !res.ok) return null;
  const text = await res.text();
  return text.startsWith('CLK1:') ? text : null;
}

export function cloudStatus(): { linked: boolean; lastPushAt: number; lastPushOk: boolean } {
  return { linked: cloudKey() !== null, lastPushAt, lastPushOk };
}