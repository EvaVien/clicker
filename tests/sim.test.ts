// Баланс-симуляция (§8 аудита): бот играет как реальный игрок — активные сессии
// после вознесения и при возвращении, между ними idle. Перки и вознесение по правилам.
import { describe, it, expect } from 'vitest';
import Decimal from 'break_infinity.js';
import { newState, type GameState } from '../src/game/state';
import { GENERATORS, price, incomePerSec, buyMany, isRevealed } from '../src/game/generators';
import { tapGain } from '../src/game/tick';
import { pendingEssence, ascend } from '../src/game/prestige';
import { perkCost, availableEssence, buyPerk } from '../src/game/perks';

const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const TOTAL_DAYS = 120;
const PERK_PRIORITY = ['start', 'offline', 'tap', 'fraction', 'rune'];

function fmtT(ms: number): string {
  if (ms < 0) return '—';
  if (ms < MIN) return Math.round(ms / SEC) + ' с';
  if (ms < HOUR) return Math.round(ms / MIN) + ' мин';
  if (ms < DAY) return (ms / HOUR).toFixed(1) + ' ч';
  return (ms / DAY).toFixed(1) + ' д';
}

interface SimResult {
  unlockAt: Record<string, number>;
  firstAscendAt: number;
  ascDay7: number;
  ascDay30: number;
  totalDay1: string;
  totalDay7: string;
  totalDay30: string;
  peakDay1: string;
  peakDay30: string;
  essenceDay30: number;
  tapShareAt2h: number;
}

function simulate(): SimResult {
  let s: GameState = newState(0);
  let t = 0;
  let peak = new Decimal(0);
  let activeUntil = 2 * HOUR; // первая активная сессия
  let lastDay = 0;
  const unlockAt: Record<string, number> = {};
  let firstAscendAt = -1;
  let ascCount = 0;
  const res: SimResult = {
    unlockAt,
    firstAscendAt: -1,
    ascDay7: 0,
    ascDay30: 0,
    totalDay1: '0',
    totalDay7: '0',
    totalDay30: '0',
    peakDay1: '0',
    peakDay30: '0',
    essenceDay30: 0,
    tapShareAt2h: 0,
  };

  function buyBest(): void {
    const now = incomePerSec(s);
    let bestId: string | null = null;
    let bestEff = 0;
    for (const def of GENERATORS) {
      if (!isRevealed(s, def.id)) continue;
      const owned = s.generators[def.id] ?? 0;
      const cost = price(def.id, owned);
      if (s.gold.lt(cost)) continue;
      const after = incomePerSec({ ...s, generators: { ...s.generators, [def.id]: owned + 1 } });
      const eff = after.sub(now).div(cost).toNumber();
      if (eff > bestEff) {
        bestEff = eff;
        bestId = def.id;
      }
    }
    if (bestId === null) return;
    const id = bestId;
    const before = s.generators[id] ?? 0;
    s = buyMany(s, id, 1);
    if ((s.generators[id] ?? 0) > before && !(id in unlockAt)) unlockAt[id] = t;
  }

  function buyPerks(): void {
    for (let guard = 0; guard < 10; guard++) {
      let changed = false;
      for (const id of PERK_PRIORITY) {
        const next = buyPerk(s, id);
        if (next !== s) {
          s = next;
          changed = true;
          break;
        }
      }
      if (!changed) return;
    }
  }

  function accrue(dt: number, tapsPerSec: number): void {
    t += dt;
    const inc = incomePerSec(s);
    if (inc.gt(peak)) peak = inc;
    const earned = inc.mul(dt / 1000);
    s = {
      ...s,
      gold: s.gold.add(earned),
      totalAllTime: s.totalAllTime.add(earned),
      totalThisRun: s.totalThisRun.add(earned),
    };
    if (tapsPerSec > 0) {
      const taps = Math.round((tapsPerSec * dt) / 1000);
      const gain = tapGain(s).mul(taps);
      s = {
        ...s,
        gold: s.gold.add(gain),
        totalAllTime: s.totalAllTime.add(gain),
        totalThisRun: s.totalThisRun.add(gain),
        stats: { ...s.stats, taps: s.stats.taps + taps },
      };
    }
  }

  function decisions(): void {
    buyBest();
    buyPerks();
    const gain = pendingEssence(s);
    if (gain >= Math.max(5, s.essence * 2)) {
      s = ascend(s, t);
      ascCount++;
      if (firstAscendAt < 0) firstAscendAt = t;
      activeUntil = t + 20 * MIN; // после вознесения игрок раскручивает забег тапами
      buyPerks();
    }
  }

  function markers(): void {
    const day = Math.floor(t / DAY);
    if (day > lastDay) {
      lastDay = day;
      activeUntil = Math.max(activeUntil, t + 10 * MIN); // ежедневное возвращение
    }
    if (t >= 2 * HOUR && res.tapShareAt2h === 0) {
      const inc = incomePerSec(s).toNumber();
      const tap = 2 * tapGain(s).toNumber();
      res.tapShareAt2h = inc + tap > 0 ? tap / (inc + tap) : 0;
    }
    if (t >= DAY && res.totalDay1 === '0') {
      res.totalDay1 = s.totalAllTime.toString();
      res.peakDay1 = peak.toString();
    }
    if (t >= 7 * DAY && res.totalDay7 === '0') {
      res.totalDay7 = s.totalAllTime.toString();
      res.ascDay7 = ascCount;
    }
    if (t >= 30 * DAY && res.totalDay30 === '0') {
      res.totalDay30 = s.totalAllTime.toString();
      res.peakDay30 = peak.toString();
      res.ascDay30 = ascCount;
      res.essenceDay30 = s.essence;
    }
  }

  // Фаза 1: два часа активной игры, шаг 1 с
  for (let i = 0; i < 2 * 3600; i++) {
    accrue(SEC, 2);
    decisions();
    markers();
  }
  // Фаза 2: idle до 120 суток с активными сессиями, шаг 10 минут
  const step = 10 * MIN;
  while (t < TOTAL_DAYS * DAY) {
    accrue(step, t < activeUntil ? 2 : 0);
    decisions();
    markers();
  }
  res.firstAscendAt = firstAscendAt;
  return res;
}

const R = simulate();

console.log(
  '[сим] ' + GENERATORS.map((d) => d.id + ':' + fmtT(R.unlockAt[d.id] ?? -1)).join(' ')
);
console.log(
  '[сим] первое вознесение ' + fmtT(R.firstAscendAt) +
    ' · вознесений к 7 д ' + R.ascDay7 + ' · к 30 д ' + R.ascDay30 +
    ' · эссенция к 30 д ' + R.essenceDay30
);
console.log(
  '[сим] всего 1 д ' + R.totalDay1 + ' · 7 д ' + R.totalDay7 + ' · 30 д ' + R.totalDay30 +
    ' · пик дохода 1 д ' + R.peakDay1 + '/с · 30 д ' + R.peakDay30 + '/с' +
    ' · доля тапа на 2 ч ' + Math.round(R.tapShareAt2h * 100) + '%'
);

describe('симуляция баланса', () => {
  it('первая ступень покупается быстрее чем за 2 минуты', () => {
    expect(R.unlockAt['exile'] ?? Infinity).toBeLessThanOrEqual(120 * SEC);
  });
  it('все 12 ступеней открываются по порядку, без стен', () => {
    let prev = -1;
    for (const def of GENERATORS) {
      const at = R.unlockAt[def.id];
      expect(at).toBeDefined();
      expect(at!).toBeGreaterThan(prev);
      prev = at!;
    }
  });
  it('алтарь достижим в первые два часа активной игры', () => {
    expect(R.unlockAt['altar'] ?? Infinity).toBeLessThanOrEqual(2 * HOUR);
  });
  it('первое вознесение не позже двух суток', () => {
    expect(R.firstAscendAt).toBeGreaterThan(0);
    expect(R.firstAscendAt).toBeLessThanOrEqual(48 * HOUR);
  });
  it('сердце пепла достижимо за 120 суток', () => {
    expect(R.unlockAt['heart'] ?? Infinity).toBeLessThanOrEqual(TOTAL_DAYS * DAY);
  });
  it('прогресс строго растёт между контрольными днями', () => {
    expect(new Decimal(R.totalDay7).gt(new Decimal(R.totalDay1))).toBe(true);
    expect(new Decimal(R.totalDay30).gt(new Decimal(R.totalDay7))).toBe(true);
  });
  it('к неделе у бота несколько вознесений', () => {
    expect(R.ascDay7).toBeGreaterThanOrEqual(2);
  });
  it('пик дохода к 30 дню выше, чем к первому', () => {
    expect(new Decimal(R.peakDay30).gt(new Decimal(R.peakDay1))).toBe(true);
  });
}, 120_000);