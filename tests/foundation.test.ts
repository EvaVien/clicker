import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { newState } from '../src/game/state';
import { syncFingerprint } from '../src/save/save';

// Своё хранилище: тест не зависит от того, как мокают localStorage другие файлы.
function makeStorage() {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => { map.delete(k); },
    setItem: (k: string, v: string) => { map.set(k, String(v)); },
  };
}

describe('FND-004 отпечаток состояния', () => {
  const base = () => newState(1_000_000);

  it('золото меняет отпечаток', () => {
    const a = base();
    const b = { ...a, gold: a.gold.add(1) };
    expect(syncFingerprint(a)).not.toBe(syncFingerprint(b));
  });

  it('пассивный доход без покупок помечает состояние изменённым', () => {
    const a = base();
    const gain = a.gold.add(1000);
    const b = { ...a, gold: gain, totalAllTime: a.totalAllTime.add(1000) };
    expect(syncFingerprint(a)).not.toBe(syncFingerprint(b));
  });

  it('статистика меняет отпечаток', () => {
    const a = base();
    const b = { ...a, stats: { ...a.stats, taps: a.stats.taps + 1 } };
    expect(syncFingerprint(a)).not.toBe(syncFingerprint(b));
  });

  it('одинаковое состояние даёт одинаковый отпечаток', () => {
    expect(syncFingerprint(base())).toBe(syncFingerprint(base()));
  });

  it('порядок ключей не влияет', () => {
    const a = base();
    const b = { ...a, generators: { vault: 3, altar: 1 } };
    const c = { ...a, generators: { altar: 1, vault: 3 } };
    expect(syncFingerprint(b)).toBe(syncFingerprint(c));
  });

  it('отпечаток не зависит от часов', () => {
    const s = base();
    const first = syncFingerprint(s);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 5 * 3600_000);
    expect(syncFingerprint(s)).toBe(first);
    vi.restoreAllMocks();
  });
});

describe('FND-005 очередь синхронизации', () => {
  const KEY = 'a'.repeat(32);
  let storage: ReturnType<typeof makeStorage>;

  beforeEach(() => {
    vi.resetModules();
    storage = makeStorage();
    storage.setItem('poeclicker.cloud', KEY);
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('второй снимок не теряется и уходит после первого', async () => {
    const bodies: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });

    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(String(init.body));
      if (bodies.length === 1) await gate;
      return new Response(JSON.stringify({ ok: true, rev: bodies.length }), {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'X-Rev': String(bodies.length) },
      });
    }));

    const { syncSave, pushSave } = await import('../src/save/cloud');
    const first = syncSave('CLK1:AAA', 'fp1');
    pushSave('CLK1:BBB');            // раньше это создавало второй конкурентный PUT
    expect(bodies.length).toBe(1);   // второй запрос ещё не ушёл
    release();
    await first;
    expect(bodies).toEqual(['CLK1:AAA', 'CLK1:BBB']);
  });

  it('409 не подменяет ревизию и блокирует автоотправку', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => {
      calls++;
      return new Response(JSON.stringify({ error: 'conflict', rev: 7 }), {
        status: 409,
        headers: { 'Content-Type': 'application/json', 'X-Rev': '7' },
      });
    }));

    const { syncSave } = await import('../src/save/cloud');
    expect(await syncSave('CLK1:AAA', 'fp1')).toBe(false);
    expect(storage.getItem('poeclicker.cloud.rev:' + KEY)).toBeNull();
    expect(await syncSave('CLK1:BBB', 'fp2')).toBe(false);
    expect(calls).toBe(1);
  });
});