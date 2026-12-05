import Decimal from 'break_infinity.js';
import type { GameState } from './state';

export type UpgradeChannel = 'income' | 'tap' | 'rune' | 'offline' | 'crit';

export interface UpgradeDef {
  id: string;
  name: string;
  desc: string;
  hint: string;
  cost: number;
  channel: UpgradeChannel;
  value: number;
  unlock: (s: GameState) => boolean;
}

// Одноразовые улучшения за золото. По умолчанию ничего не куплено —
// все множители равны 1, поэтому старая математика и тесты не меняются.
export const UPGRADES: UpgradeDef[] = [
  { id: 'u_tap1', name: 'Уголь в ладони', desc: 'Тап ×2', hint: '250 золота всего', cost: 500, channel: 'tap', value: 2, unlock: (s) => s.totalAllTime.gte(250) },
  { id: 'u_inc1', name: 'Пепельный мех', desc: 'Доход ×1.5', hint: '1 000 золота всего', cost: 2000, channel: 'income', value: 1.5, unlock: (s) => s.totalAllTime.gte(1000) },
  { id: 'u_rune1', name: 'Чутьё на руны', desc: 'Руны ×1.5', hint: '5 рун поймано', cost: 10000, channel: 'rune', value: 1.5, unlock: (s) => s.stats.runes >= 5 },
  { id: 'u_off1', name: 'Тихая стража', desc: 'Оффлайн ×1.5', hint: '10 000 золота всего', cost: 20000, channel: 'offline', value: 1.5, unlock: (s) => s.totalAllTime.gte(10000) },
  { id: 'u_tap2', name: 'Клеймо жара', desc: 'Тап ×3', hint: '500 тапов', cost: 50000, channel: 'tap', value: 3, unlock: (s) => s.stats.taps >= 500 },
  { id: 'u_inc2', name: 'Кузнечный договор', desc: 'Доход ×2', hint: '10 Кузниц', cost: 100000, channel: 'income', value: 2, unlock: (s) => (s.generators.forge ?? 0) >= 10 },
  { id: 'u_crit', name: 'Острая искра', desc: 'Крит +5%', hint: '50 критов', cost: 500000, channel: 'crit', value: 0.05, unlock: (s) => s.stats.crits >= 50 },
  { id: 'u_rune2', name: 'Голод рун', desc: 'Руны ×2', hint: '25 рун поймано', cost: 1000000, channel: 'rune', value: 2, unlock: (s) => s.stats.runes >= 25 },
  { id: 'u_off2', name: 'Долгий сон', desc: 'Оффлайн ×2', hint: '1 час у круга', cost: 2000000, channel: 'offline', value: 2, unlock: (s) => s.stats.playMs >= 3600000 },
  { id: 'u_inc3', name: 'Обелиск памяти', desc: 'Доход ×2', hint: '1 Обелиск', cost: 5000000, channel: 'income', value: 2, unlock: (s) => (s.generators.obelisk ?? 0) >= 1 },
];

function getDef(id: string): UpgradeDef {
  const def = UPGRADES.find((u) => u.id === id);
  if (!def) throw new Error('unknown upgrade: ' + id);
  return def;
}

export function hasUpgrade(s: GameState, id: string): boolean {
  return s.upgrades.includes(id);
}

export function isUnlocked(s: GameState, def: UpgradeDef): boolean {
  return def.unlock(s);
}

// Чистая функция: не открыто, уже куплено или не хватает золота — то же состояние
export function buyUpgrade(s: GameState, id: string): GameState {
  const def = getDef(id);
  if (hasUpgrade(s, id) || !isUnlocked(s, def) || s.gold.lt(def.cost)) return s;
  return { ...s, gold: s.gold.sub(def.cost), upgrades: [...s.upgrades, id] };
}

function multFor(s: GameState, channel: UpgradeChannel): number {
  let m = 1;
  for (const def of UPGRADES) {
    if (def.channel === channel && hasUpgrade(s, def.id)) m *= def.value;
  }
  return m;
}

export function upgradeIncomeMult(s: GameState): number { return multFor(s, 'income'); }
export function upgradeTapMult(s: GameState): number { return multFor(s, 'tap'); }
export function upgradeRuneMult(s: GameState): number { return multFor(s, 'rune'); }
export function upgradeOfflineMult(s: GameState): number { return multFor(s, 'offline'); }
export function upgradeCritBonus(s: GameState): number {
  let b = 0;
  for (const def of UPGRADES) {
    if (def.channel === 'crit' && hasUpgrade(s, def.id)) b += def.value;
  }
  return b;
}

// Цена Decimal — чтобы сравнивать с золотом без потери точности
export function upgradeCost(def: UpgradeDef): Decimal {
  return new Decimal(def.cost);
}