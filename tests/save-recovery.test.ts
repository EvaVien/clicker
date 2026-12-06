import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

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

const SAVE_KEY = 'poeclicker.save';
const code = (json: string) => 'CLK1:' + btoa(json);
const v8 = (gold: string) =>
  JSON.stringify({
    v: 8, gold, generators: {}, totalAllTime: gold, totalThisRun: gold,
    essence: 0, ascensions: 0, perks: {}, upgrades: [], comboCount: 0,
    comboLastAt: 0, stats: { taps: 0, crits: 0, runes: 0, playMs: 0 },
    achievements: [], lastUpdate: 1700000000000, settings: {},
  });

async function freshSave() {
  vi.resetModules();
  const storage = makeStorage();
  vi.stubGlobal('localStorage', storage);
  const ns = await import('../src/save/save');
  return { storage, ns, ...ns };
}

describe('FND-008 миграции и версии', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('v1 доходит до v8 с дефолтами новых полей', async () => {
    const { importCode } = await freshSave();
    const st = importCode(code(JSON.stringify({
      v: 1, gold: '1000', generators: { exile: 2 }, totalAllTime: '1000', lastUpdate: 1700000000000,
    })));
    expect(st).not.toBeNull();
    expect(st!.v).toBe(8);
    expect(st!.gold.toString()).toBe('1000');
    expect(st!.generators.exile).toBe(2);
    expect(st!.essence).toBe(0);
    expect(st!.ascensions).toBe(0);
    expect(st!.stats.taps).toBe(0);
    expect(st!.achievements).toEqual([]);
    expect(st!.perks).toEqual({});
    expect(st!.upgrades).toEqual([]);
    expect(st!.comboCount).toBe(0);
  });

  it('v2: totalThisRun считается как totalAllTime минус 1e8*essence^3', async () => {
    const { importCode } = await freshSave();
    const st = importCode(code(JSON.stringify({
      v: 2, gold: '500', totalAllTime: '500', essence: 0, ascensions: 0, lastUpdate: 1700000000000,
    })));
    expect(st!.totalThisRun.toString()).toBe('500');
  });

  it('v2: отрицательный totalThisRun зажимается в ноль', async () => {
    const { importCode } = await freshSave();
    const st = importCode(code(JSON.stringify({
      v: 2, gold: '10', totalAllTime: '10', essence: 1, ascensions: 0, lastUpdate: 1700000000000,
    })));
    expect(st!.totalThisRun.toString()).toBe('0');
  });

  it('неизвестная будущая версия отклоняется при импорте', async () => {
    const { importCode } = await freshSave();
    expect(importCode(code(JSON.stringify({ v: 99, gold: '1', totalAllTime: '1', lastUpdate: 1 })))).toBeNull();
  });

    it('будущая версия в localStorage: read-only отказ, оригинал уцелевает в .future', async () => {
    const { storage, ns, load, save, importCode } = await freshSave();
    const original = JSON.stringify({ v: 99, gold: '777', totalAllTime: '777', lastUpdate: 1700000000000 });
    storage.setItem(SAVE_KEY, original);
    const st = load(Date.now());
    expect(st.gold.toString()).toBe('0');
    expect(storage.getItem(SAVE_KEY + '.future')).toBe(original);
    expect(storage.getItem(SAVE_KEY)).toBe(original);
    const valid = importCode(code(v8('1')))!;
    save(valid);
    expect(ns.saveError).toBe(true);
    expect(storage.getItem(SAVE_KEY)).toBe(original);
  });

  it('повреждённый текущий сейв: байты сохраняются в .backup, выдаётся новое состояние', async () => {
    const { storage, load } = await freshSave();
    const broken = '{{{ это не json';
    storage.setItem(SAVE_KEY, broken);
    const st = load(Date.now());
    expect(st.gold.toString()).toBe('0');
    expect(storage.getItem(SAVE_KEY + '.backup')).toBe(broken);
    expect(storage.getItem(SAVE_KEY)).toBe(broken);
  });

  it('обрезанный base64, пустая строка и чужой префикс дают null', async () => {
    const { importCode } = await freshSave();
    expect(importCode('CLK1:eyJ2Ijo4')).toBeNull();
    expect(importCode('CLK1:')).toBeNull();
    expect(importCode('')).toBeNull();
    expect(importCode('NOTCLK1:eyJ2Ijo4')).toBeNull();
  });
});

describe('FND-007 backup, восстановление, экспорт/импорт', () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('export → import сохраняет значимые поля', async () => {
    const { importCode, exportCode } = await freshSave();
    const src = importCode(code(v8('12345')))!;
    const back = importCode(exportCode(src))!;
    expect(back.gold.toString()).toBe(src.gold.toString());
    expect(back.totalAllTime.toString()).toBe(src.totalAllTime.toString());
    expect(back.essence).toBe(src.essence);
    expect(back.ascensions).toBe(src.ascensions);
    expect(back.stats).toEqual(src.stats);
    expect(back.achievements).toEqual(src.achievements);
    expect(back.upgrades).toEqual(src.upgrades);
    expect(back.perks).toEqual(src.perks);
    expect(back.comboCount).toBe(src.comboCount);
  });

  it('forceBackup ротирует три слота, старшие копии не теряются', async () => {
    const { storage, forceBackup, restoreBackup } = await freshSave();
    storage.setItem(SAVE_KEY, v8('1'));
    forceBackup();
    storage.setItem(SAVE_KEY, v8('2'));
    forceBackup();
    storage.setItem(SAVE_KEY, v8('3'));
    forceBackup();
    expect(storage.getItem(SAVE_KEY + '.bak1')).toBe(v8('3'));
    expect(storage.getItem(SAVE_KEY + '.bak2')).toBe(v8('2'));
    expect(storage.getItem(SAVE_KEY + '.bak3')).toBe(v8('1'));
    const old = restoreBackup(3);
    expect(old!.gold.toString()).toBe('1');
  });

  it('восстановление из пустого слота даёт null', async () => {
    const { restoreBackup } = await freshSave();
    expect(restoreBackup(2)).toBeNull();
  });

  it('повреждённый слот не ломает соседние копии', async () => {
    const { storage, forceBackup, restoreBackup } = await freshSave();
    storage.setItem(SAVE_KEY, v8('5'));
    forceBackup();
    storage.setItem(SAVE_KEY + '.bak2', 'мусор');
    expect(restoreBackup(2)).toBeNull();
    expect(restoreBackup(1)!.gold.toString()).toBe('5');
  });
});