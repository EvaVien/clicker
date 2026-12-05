// Автотесты ядра «Пепельного Круга». Запуск: npm test
// Тесты лежат вне src — в сборку игры не попадают и на неё не влияют.
import { tiersFor, critTraitChance } from '../src/game/traits';
import { describe, it, expect, afterEach, vi } from 'vitest';
import Decimal from 'break_infinity.js';
import { newState } from '../src/game/state';
import {
  GENERATORS,
  price,
  bulkPrice,
  maxAffordable,
  purchaseCount,
  milestoneInfo,
  unitIncome,
  incomePerSec,
  buyMany,
  isRevealed,
} from '../src/game/generators';
import { formatNumber, formatRate, formatDuration } from '../src/game/format';
import {
  essenceEarnedFor,
  pendingEssence,
  nextEssenceAt,
  prestigeMultiplier,
  ascend,
} from '../src/game/prestige';
import {
  PERKS,
  perkCost,
  spentEssence,
  availableEssence,
  buyPerk,
  tapMultiplier,
  offlineMultiplier,
  tapIncomeFraction,
  runeBonusSeconds,
  startGold,
} from '../src/game/perks';
import { tick, offlineGain, tapGain, tap, runeBonus, collectRune, runeGapFor, dropRuneChain } from '../src/game/tick';
import { ACHIEVEMENTS, achievementMultiplier, checkAchievements } from '../src/game/achievements';
import { save, load, exportCode, importCode } from '../src/save/save';
import { SAVE_VERSION, OFFLINE_CAP_MS } from '../src/game/constants';

const D = (n: number | string): Decimal => new Decimal(n);
const HOUR = 3600_000;

describe('формат чисел', () => {
  it('читаемые числа до миллиона и суффиксы дальше', () => {
    const cases: [number, string][] = [
      [999, '999'],
      [12345, '12 345'],
      [999999, '999 999'],
      [1e6, '1.00M'],
      [1.49e6, '1.49M'],
      [23.4e6, '23.4M'],
      [231e6, '231M'],
      [1e9, '1.00B'],
      [1.23e12, '1.23T'],
    ];
    for (const [n, want] of cases) expect(formatNumber(D(n))).toBe(want);
  });

  it('доход: до 10 с одним знаком, дальше как число', () => {
    expect(formatRate(D(0.1))).toBe('0.1');
    expect(formatRate(D(2.5))).toBe('2.5');
    expect(formatRate(D(10))).toBe('10');
    expect(formatRate(D(12345))).toBe('12 345');
  });

  it('длительность: секунды, минуты, часы, дни', () => {
    expect(formatDuration(40_000)).toBe('40 с');
    expect(formatDuration(300_000)).toBe('5 мин');
    expect(formatDuration(8_040_000)).toBe('2 ч 14 мин');
    expect(formatDuration(76 * HOUR)).toBe('3 д 4 ч');
  });
});

describe('цены и опт', () => {
  it('цена первой покупки и рост 1.15 за штуку', () => {
    expect(price('exile', 0).toString()).toBe('15');
    expect(price('exile', 1).toString()).toBe('18'); // 15 × 1.15 = 17.25 → 18
    expect(price('digger', 0).toString()).toBe('100');
  });

  it('опт — сумма прогрессии, округление один раз', () => {
    expect(bulkPrice('exile', 0, 1).toString()).toBe('15');
    expect(bulkPrice('exile', 0, 10).toString()).toBe('305');
    expect(bulkPrice('exile', 0, 13).toString()).toBe('516');
    expect(bulkPrice('digger', 0, 4).toString()).toBe('500');
  });

  it('«Макс» подбирает ровно столько, сколько по карману', () => {
    const st = newState(0);
    st.gold = D(526);
    expect(maxAffordable(st, 'exile')).toBe(13);
    expect(maxAffordable(st, 'digger')).toBe(4);
    st.gold = D(0);
    expect(maxAffordable(st, 'exile')).toBe(0);
    // в режиме «Макс» показываем цену хотя бы одной штуки
    expect(purchaseCount(st, 'exile', 'max')).toBe(1);
  });

  it('покупка списывает ровно показанную цену', () => {
    const st = newState(0);
    st.gold = D(1000);
    const next = buyMany(st, 'exile', 10);
    expect(next).not.toBe(st);
    expect(next.gold.toString()).toBe('695'); // 1000 − 305
    expect(next.generators.exile).toBe(10);
    expect(next.totalAllTime.toString()).toBe('0'); // траты не уменьшают «всего»
  });

  it('не хватает золота — то же состояние без изменений', () => {
    const st = newState(0);
    expect(buyMany(st, 'exile', 1)).toBe(st);
  });

  it('открытие ступени: первый всегда, остальные по половине цены', () => {
    const st = newState(0);
    expect(isRevealed(st, 'exile')).toBe(true);
    expect(isRevealed(st, 'digger')).toBe(false);
    st.totalAllTime = D(50); // половина цены Старателя
    expect(isRevealed(st, 'digger')).toBe(true);
  });
});

describe('вехи', () => {
  it('удвоение на 10/25/50/100/150/200 и продолжение каждые 100', () => {
    expect(milestoneInfo(0)).toEqual({ multiplier: 1, next: 10, fraction: 0 });
    expect(milestoneInfo(10).multiplier).toBe(2);
    expect(milestoneInfo(199).multiplier).toBe(32);
    expect(milestoneInfo(200).multiplier).toBe(64);
    expect(milestoneInfo(200).next).toBe(300);
    expect(milestoneInfo(250).multiplier).toBe(64);
    expect(milestoneInfo(250).fraction).toBeCloseTo(0.5);
    expect(milestoneInfo(300).multiplier).toBe(128);
    expect(milestoneInfo(1000).multiplier).toBe(16384);
    expect(milestoneInfo(1000).next).toBe(1100);
  });

  it('доход штуки учитывает веху', () => {
    expect(unitIncome('exile', 9).toString()).toBe('0.1');
    expect(unitIncome('exile', 10).toString()).toBe('0.2');
  });
});

describe('доход и прирост', () => {
  it('доход = штуки × веха × эссенция × достижения', () => {
    const st = newState(0);
    st.generators = { exile: 9, digger: 3 };
    st.essence = 5; // ×2
    expect(incomePerSec(st).toString()).toBe('7.8'); // (0.9 + 3) × 2
  });

  it('прирост в строке совпадает с полным пересчётом', () => {
    const st = newState(0);
    st.generators = { exile: 9, digger: 3 };
    st.essence = 5;
    const gm = prestigeMultiplier(5) * achievementMultiplier(0);
    const analytic = unitIncome('exile', 10)
      .mul(10)
      .sub(unitIncome('exile', 9).mul(9))
      .mul(gm);
    const full = incomePerSec({ ...st, generators: { ...st.generators, exile: 10 } }).sub(
      incomePerSec(st)
    );
    expect(analytic.toString()).toBe('2.2');
    expect(analytic.toString()).toBe(full.toString());
  });

  it('каждое достижение даёт +2%', () => {
    expect(achievementMultiplier(0)).toBe(1);
    expect(achievementMultiplier(10)).toBeCloseTo(1.2);
    expect(achievementMultiplier(28)).toBeCloseTo(1.56);
  });
});

describe('эссенция и вознесение', () => {
  it('квадратный корень: 1e9 за забег = 5 эссенции', () => {
    expect(essenceEarnedFor(D(0))).toBe(0);
    expect(essenceEarnedFor(D(1e8))).toBe(1);
    expect(essenceEarnedFor(D(1e9))).toBe(5);
    expect(essenceEarnedFor(D(4e9))).toBe(10);
    expect(nextEssenceAt(5).toNumber()).toBe(1e9);
    expect(nextEssenceAt(1).toNumber()).toBeCloseTo(4e7, 2);
    expect(prestigeMultiplier(0)).toBe(1);
    expect(prestigeMultiplier(5)).toBe(2);
  });

  it('вознесение сбрасывает забег, но хранит мету и наследие', () => {
    const st = newState(0);
    st.gold = D(500);
    st.generators = { exile: 5 };
    st.totalThisRun = D(1e9);
    st.totalAllTime = D(999);
    st.essence = 3;
    st.ascensions = 1;
    st.perks = { start: 2 };
    st.achievements = ['first-tap'];
    st.stats.taps = 7;
    expect(pendingEssence(st)).toBe(5);
    const a = ascend(st, 12345);
    expect(a.gold.toNumber()).toBe(10000); // наследие 2 уровня
    expect(a.generators).toEqual({});
    expect(a.totalThisRun.toNumber()).toBe(0);
    expect(a.totalAllTime.toString()).toBe('999');
    expect(a.essence).toBe(8);
    expect(a.ascensions).toBe(2);
    expect(a.perks).toEqual({ start: 2 });
    expect(a.achievements).toEqual(['first-tap']);
    expect(a.stats.taps).toBe(7);
    expect(a.lastUpdate).toBe(12345);
  });

  it('нечего возносить — то же состояние', () => {
    const st = newState(0);
    st.totalThisRun = D(1e6);
    expect(ascend(st, 1)).toBe(st);
  });
});

describe('древо эссенции', () => {
  it('цена уровня растёт втрое', () => {
    expect(perkCost('tap', 0)).toBe(3);
    expect(perkCost('tap', 1)).toBe(9);
    expect(perkCost('tap', 2)).toBe(27);
    expect(spentEssence({ tap: 2 })).toBe(12);
    expect(new Set(PERKS.map((p) => p.id)).size).toBe(PERKS.length);
  });

  it('покупка тратит остаток, но не уменьшает множитель', () => {
    const st = newState(0);
    st.essence = 10;
    const b = buyPerk(st, 'tap');
    expect(b).not.toBe(st);
    expect(b.perks.tap).toBe(1);
    expect(b.essence).toBe(10); // вся эссенция на месте
    expect(availableEssence(b)).toBe(7);
    expect(prestigeMultiplier(b.essence)).toBe(prestigeMultiplier(st.essence));
    expect(buyPerk(b, 'tap')).toBe(b); // второй уровень за 9 — не по карману
  });

  it('максимальный уровень не купить', () => {
    const st = newState(0);
    st.essence = 1000;
    st.perks = { tap: 3 };
    expect(buyPerk(st, 'tap')).toBe(st);
  });

  it('эффекты перков считаются по формулам', () => {
    expect(tapMultiplier({ tap: 3 })).toBe(8);
    expect(offlineMultiplier({ offline: 4 })).toBe(2);
    expect(tapIncomeFraction({ fraction: 3 })).toBeCloseTo(0.11);
    expect(runeBonusSeconds({ rune: 3 })).toBe(90);
    expect(startGold({ start: 4 })).toBe(1e6);
    expect(startGold({})).toBe(0);
  });
});

describe('тик и оффлайн', () => {
  it('доход по часам: 10 Старателей = 20/с', () => {
    const st = newState(0);
    st.generators = { digger: 10 };
    const t = tick(st, 1000);
    expect(t.gold.toString()).toBe('20');
    expect(t.stats.playMs).toBe(250); // оффлайн-скачок не попадает в счётчик
    expect(t.lastUpdate).toBe(1000);
  });

  it('кап 12 часов: 48 часов отсутствия оплачиваются как 12', () => {
    expect(OFFLINE_CAP_MS).toBe(12 * HOUR);
    const st = newState(0);
    st.generators = { digger: 10 };
    expect(tick(st, 48 * HOUR).gold.toNumber()).toBe(864000);
    const r = offlineGain(st, 48 * HOUR);
    expect(r.awayMs).toBe(48 * HOUR);
    expect(r.paidMs).toBe(12 * HOUR);
    expect(r.gain.toNumber()).toBe(864000);
  });

  it('перк оффлайна умножает только долгое отсутствие', () => {
    const st = newState(0);
    st.generators = { digger: 10 };
    st.perks = { offline: 2 }; // ×1.5
    expect(tick(st, 3 * HOUR).gold.toNumber()).toBe(324000);
    expect(offlineGain(st, 48 * HOUR).gain.toNumber()).toBe(1296000);
    const live = newState(0);
    live.generators = { digger: 10 };
    live.perks = { offline: 2 };
    expect(tick(live, 100).gold.toString()).toBe('2'); // обычный тик без множителя
  });

  it('часы назад не ломают доход', () => {
    const st = newState(5000);
    const t = tick(st, 4000);
    expect(t.gold.toString()).toBe('0');
    expect(t.lastUpdate).toBe(4000);
  });

  it('тап: минимум 1, доля дохода, перки и крит', () => {
    const fresh = newState(0);
    expect(tapGain(fresh).toString()).toBe('1');
    const st = newState(0);
    st.generators = { digger: 20 }; // 40/с
    expect(tapGain(st).toString()).toBe('2');
    st.perks = { tap: 1 };
    expect(tapGain(st).toString()).toBe('4');
    st.perks = { fraction: 1 };
    expect(tapGain(st).toNumber()).toBeCloseTo(2.8, 10);
    const crit = tap(fresh, true);
    expect(crit.gold.toString()).toBe('5');
    expect(crit.stats.taps).toBe(1);
    expect(crit.stats.crits).toBe(1);
  });

  it('руна: минимум 50, секунды дохода, перк чутья', () => {
    expect(runeBonus(newState(0)).toString()).toBe('50');
    const st = newState(0);
    st.generators = { digger: 20 };
    expect(runeBonus(st).toString()).toBe('1800'); // 45 с × 40
    st.perks = { rune: 1 };
    expect(runeBonus(st).toString()).toBe('2400'); // 60 с × 40
    const got = collectRune(st);
    expect(got.stats.runes).toBe(1);
    expect(got.gold.toString()).toBe('2400');
  });
});

describe('достижения', () => {
  it('28 штук, id не повторяются', () => {
    expect(ACHIEVEMENTS.length).toBe(28);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });

  it('мусорные ключи сейва не считают прогресс', () => {
    const st = newState(0);
    st.generators = { exile: 1, fake: 999 };
    const r = checkAchievements(st);
    expect(r.unlocked.map((a) => a.id)).toEqual(['first-buy']);
  });

  it('древо в цвету: 10 уровней перков', () => {
    const st = newState(0);
    st.perks = { tap: 3, offline: 4, start: 3 };
    expect(checkAchievements(st).unlocked.map((a) => a.id)).toEqual(['perk-10']);
  });

  it('открытое повторно не выдаётся', () => {
    const st = newState(0);
    st.generators = { exile: 1 };
    st.achievements = ['first-buy'];
    const r = checkAchievements(st);
    expect(r.unlocked).toEqual([]);
    expect(r.state).toBe(st);
  });
});

describe('сейв', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('код CLK1 сохраняет и возвращает всё', () => {
    const st = newState(1000);
    st.gold = D('123456');
    st.generators = { exile: 7 };
    st.essence = 4;
    st.perks = { tap: 1 };
    st.achievements = ['first-tap'];
    st.stats.taps = 9;
    st.settings = { buyMode: 'max' };
    const code = exportCode(st);
    expect(code.startsWith('CLK1:')).toBe(true);
    const back = importCode(code.replace(/(.{40})/, '$1\n')); // перенос строки не мешает
    expect(back).not.toBeNull();
    expect(back!.gold.toString()).toBe('123456');
    expect(back!.generators).toEqual({ exile: 7 });
    expect(back!.essence).toBe(4);
    expect(back!.perks).toEqual({ tap: 1 });
    expect(back!.achievements).toEqual(['first-tap']);
    expect(back!.stats.taps).toBe(9);
    expect(back!.settings).toEqual({ buyMode: 'max' });
    expect(back!.v).toBe(SAVE_VERSION);
  });

  it('мусорный код отвергается', () => {
    expect(importCode('просто текст')).toBeNull();
    expect(importCode('CLK1:%%%')).toBeNull();
  });

  it('старый сейв v5 доезжает до v6 с пустым древом', () => {
    const old = {
      v: 5,
      gold: '10',
      generators: { exile: 1 },
      totalAllTime: '10',
      totalThisRun: '10',
      essence: 0,
      ascensions: 0,
      stats: { taps: 0, crits: 0, runes: 0, playMs: 0 },
      achievements: [],
      lastUpdate: 0,
      settings: {},
    };
    const back = importCode('CLK1:' + btoa(JSON.stringify(old)));
    expect(back).not.toBeNull();
    expect(back!.v).toBe(8);
    expect(back!.perks).toEqual({});
    expect(back!.comboCount).toBe(0);
    expect(back!.comboLastAt).toBe(0);
  });

  it('цепочка миграций v1 → v6 не теряет золото', () => {
    const old = {
      v: 1,
      gold: '100',
      generators: { exile: 2 },
      totalAllTime: '500',
      lastUpdate: 0,
      settings: {},
    };
    const back = importCode('CLK1:' + btoa(JSON.stringify(old)));
    expect(back).not.toBeNull();
    expect(back!.gold.toString()).toBe('100');
    expect(back!.totalThisRun.toString()).toBe('500');
    expect(back!.essence).toBe(0);
    expect(back!.achievements).toEqual([]);
    expect(back!.perks).toEqual({});
  });

  it('save/load круг и аварийная копия битого сейва', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });
    const st = newState(0);
    st.gold = D(777);
    save(st);
    expect(load(1000).gold.toString()).toBe('777');
    store.set('poeclicker.save', '{битое');
    const fresh = load(2000);
    expect(fresh.gold.toString()).toBe('0');
    expect(store.get('poeclicker.save.backup')).toBe('{битое');
  });
});

describe('список ступеней', () => {
  it('12 ступеней, id не повторяются', () => {
    // При добавлении новых тиров это число обновляется осознанно, вместе с балансом.
    expect(GENERATORS.length).toBe(12);
    expect(new Set(GENERATORS.map((g) => g.id)).size).toBe(GENERATORS.length);
  });

  it('каждая следующая ступень дороже и доходнее предыдущей', () => {
    for (let i = 1; i < GENERATORS.length; i++) {
      const prev = GENERATORS[i - 1]!;
      const next = GENERATORS[i]!;
      expect(next.baseCost).toBeGreaterThan(prev.baseCost);
      expect(next.baseIncome).toBeGreaterThan(prev.baseIncome);
    }
  });
});

describe('облачный сейв', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubStore(): void {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });
  }

  it('ключ: 32 hex, включение, привязка и отвязка', async () => {
    stubStore();
    const c = await import('../src/save/cloud');
    expect(c.cloudKey()).toBeNull();
    const key = c.enableCloud();
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(c.cloudKey()).toBe(key);
    expect(c.isValidKey('abc')).toBe(false);
    c.unlinkCloud();
    expect(c.cloudKey()).toBeNull();
    expect(c.linkCloud(key!)).toBe(true);
    expect(c.cloudKey()).toBe(key);
  });

  it('push и pull ходят на сервер и переживают ошибки', async () => {
    stubStore();
    const c = await import('../src/save/cloud');
    c.linkCloud('a'.repeat(32));
    const fetchMock = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await c.pushSave('CLK1:test')).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0]! as unknown as [string, RequestInit];
    expect(call[0].endsWith('/' + 'a'.repeat(32))).toBe(true);
    expect(call[1].method).toBe('PUT');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('CLK1:abc', { status: 200 })));
    expect(await c.pullSave('b'.repeat(32))).toBe('CLK1:abc');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('no', { status: 404 })));
    expect(await c.pullSave('b'.repeat(32))).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('offline');
    }));
    expect(await c.pushSave('CLK1:test')).toBe(false);
    expect(await c.pullSave('b'.repeat(32))).toBeNull();
  });
}); 

describe('комбо рун', () => {
  it('первая руна начинает комбо с ×1', () => {
    const st = newState(0);
    st.generators = { digger: 20 };
    const got = collectRune(st, 1000);
    expect(got.comboCount).toBe(1);
    expect(got.comboLastAt).toBe(1000);
  });
  it('вторая руна в окне 30 с даёт ×1.25', () => {
    const st = newState(0);
    st.generators = { digger: 20 };
    st.comboCount = 1;
    st.comboLastAt = 1000;
    const got = collectRune(st, 15000); // 15 секунд спустя
    expect(got.comboCount).toBe(2);
  });
  it('руна после истечения окна сбрасывает комбо до 1', () => {
    const st = newState(0);
    st.generators = { digger: 20 };
    st.comboCount = 3;
    st.comboLastAt = 1000;
    const got = collectRune(st, 32000); // 31 секунда спустя
    expect(got.comboCount).toBe(1);
  });
  it('комбо не растёт выше максимума', () => {
    const st = newState(0);
    st.generators = { digger: 20 };
    st.comboCount = 5;
    st.comboLastAt = 1000;
    const got = collectRune(st, 15000);
    expect(got.comboCount).toBe(5);
  });
  it('в активной цепочке следующая руна идёт через 10–20 с', () => {
  const st = newState(0);
  st.comboCount = 1;
  st.comboLastAt = 1000;
  expect(runeGapFor(st, 15000)).toEqual([10000, 20000]);
});
it('после истечения окна – редкий интервал 75–150 с', () => {
  const st = newState(0);
  st.comboCount = 3;
  st.comboLastAt = 1000;
  expect(runeGapFor(st, 32000)).toEqual([75000, 150000]);
});
it('пропуск руны сбрасывает цепочку', () => {
  const st = newState(0);
  st.comboCount = 4;
  const after = dropRuneChain(st);
  expect(after.comboCount).toBe(0);
  expect(dropRuneChain(after)).toBe(after);
});
});

describe('черты ступеней', () => {
  it('пороги черт: 25 / 100 / 300', () => {
    expect(tiersFor(24)).toBe(0);
    expect(tiersFor(25)).toBe(1);
    expect(tiersFor(99)).toBe(1);
    expect(tiersFor(100)).toBe(2);
    expect(tiersFor(299)).toBe(2);
    expect(tiersFor(300)).toBe(3);
  });
  it('изгнанник усиливает тап', () => {
    const st = newState(0);
    st.generators = { exile: 25 };
    expect(tapGain(st).toNumber()).toBeCloseTo(1.15, 6);
  });
  it('старатель усиливает ранние ступени', () => {
    const st = newState(0);
    st.generators = { exile: 10, digger: 25 };
    const expected = unitIncome('exile', 10).mul(10).add(unitIncome('digger', 25).mul(25)).mul(1.3);
    expect(incomePerSec(st).toNumber()).toBeCloseTo(expected.toNumber(), 6);
  });
  it('сердце пепла даёт глобальный множитель', () => {
    const st = newState(0);
    st.generators = { exile: 10, heart: 25 };
    const expected = unitIncome('exile', 10).mul(10).add(unitIncome('heart', 25).mul(25)).mul(1.15);
    expect(incomePerSec(st).toNumber()).toBeCloseTo(expected.toNumber(), 6);
  });
  it('разлом считает зрелые соседние ступени', () => {
    const st = newState(0);
    st.generators = { exile: 25, digger: 25, rift: 25 };
    const early = unitIncome('exile', 25).mul(25).add(unitIncome('digger', 25).mul(25)).mul(1.3);
    const riftPart = unitIncome('rift', 25).mul(25);
    const expected = early.add(riftPart).mul(1.04);
    expect(incomePerSec(st).toNumber()).toBeCloseTo(expected.toNumber(), 6);
  });
  it('хранилище усиливает оффлайн', () => {
    const st = newState(0);
    st.generators = { digger: 10, vault: 25 };
    const r = offlineGain(st, 3 * 3600_000);
    expect(r.gain.toNumber()).toBeCloseTo(incomePerSec(st).toNumber() * 10800 * 1.2, 3);
  });
  it('рунный круг усиливает руны', () => {
    const st = newState(0);
    st.generators = { digger: 20, circle: 25 };
    expect(runeBonus(st).toNumber()).toBeCloseTo(incomePerSec(st).toNumber() * 45 * 1.12, 6);
  });
  it('алтарь добавляет шанс крита', () => {
    const st = newState(0);
    expect(critTraitChance(st)).toBeCloseTo(0.1, 6);
    st.generators = { altar: 25 };
    expect(critTraitChance(st)).toBeCloseTo(0.13, 6);
  });
});
describe('улучшения', () => {
  it('покупка списывает золото и помечает купленным', async () => {
    const u = await import('../src/game/upgrades');
    const st = newState(0);
    st.gold = D(1000);
    st.totalAllTime = D(300);
    const b = u.buyUpgrade(st, 'u_tap1');
    expect(b).not.toBe(st);
    expect(b.gold.toString()).toBe('500');
    expect(u.hasUpgrade(b, 'u_tap1')).toBe(true);
    expect(u.buyUpgrade(b, 'u_tap1')).toBe(b);
  });
  it('не купить без золота или без открытия', async () => {
    const u = await import('../src/game/upgrades');
    const poor = newState(0);
    poor.gold = D(10);
    poor.totalAllTime = D(300);
    expect(u.buyUpgrade(poor, 'u_tap1')).toBe(poor);
    const locked = newState(0);
    locked.gold = D(1000);
    expect(u.buyUpgrade(locked, 'u_tap1')).toBe(locked);
  });
  it('множители применяются', async () => {
    const u = await import('../src/game/upgrades');
    const st = newState(0);
    st.upgrades = ['u_inc1', 'u_inc2'];
    expect(u.upgradeIncomeMult(st)).toBe(3);
    expect(u.upgradeTapMult(st)).toBe(1);
  });
  it('по умолчанию всё нейтрально', async () => {
    const u = await import('../src/game/upgrades');
    const st = newState(0);
    expect(u.upgradeIncomeMult(st)).toBe(1);
    expect(u.upgradeTapMult(st)).toBe(1);
    expect(u.upgradeRuneMult(st)).toBe(1);
    expect(u.upgradeOfflineMult(st)).toBe(1);
    expect(u.upgradeCritBonus(st)).toBe(0);
  });
  it('сейв хранит улучшения', () => {
    const st = newState(0);
    st.upgrades = ['u_tap1'];
    const back = importCode(exportCode(st));
    expect(back!.upgrades).toEqual(['u_tap1']);
  });
});