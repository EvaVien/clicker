import Decimal from 'break_infinity.js';
import { TAP_INCOME_FRACTION, RUNE_BONUS_SECONDS } from './constants';
import { formatNumber } from './format';
import type { GameState } from './state';

export interface PerkDef {
  id: string;
  name: string;
  desc: string;
  rune: string;
  baseCost: number; // цена первого уровня в эссенции
  maxLevel: number;
}

// Древо эссенции. Множитель дохода считается от ВСЕЙ эссенции (state.essence),
// а перки тратят свободный остаток: покупка перка никогда не уменьшает доход.
export const PERKS: PerkDef[] = [
  { id: 'tap', name: 'Печать жара', desc: 'Тап бьёт вдвое сильнее за каждый уровень', rune: 'forge', baseCost: 3, maxLevel: 3 },
  { id: 'offline', name: 'Пепельный договор', desc: '+25% к оффлайн-доходу за уровень', rune: 'vault', baseCost: 4, maxLevel: 4 },
  { id: 'start', name: 'Наследие пепла', desc: 'Новый забег начинается с золота', rune: 'digger', baseCost: 5, maxLevel: 4 },
  { id: 'fraction', name: 'Голос круга', desc: 'Тап черпает +2% дохода/с за уровень', rune: 'circle', baseCost: 6, maxLevel: 3 },
  { id: 'rune', name: 'Чутьё на руны', desc: 'Блуждающая руна приносит +15 с дохода за уровень', rune: 'rift', baseCost: 5, maxLevel: 3 },
];

const COST_GROWTH = 3; // каждый следующий уровень втрое дороже
const START_GOLD = [0, 1e3, 1e4, 1e5, 1e6];

function getDef(id: string): PerkDef {
  const def = PERKS.find((item) => item.id === id);
  if (!def) throw new Error('unknown perk: ' + id);
  return def;
}

export function perkCost(id: string, level: number): number {
  return Math.ceil(getDef(id).baseCost * Math.pow(COST_GROWTH, level));
}

function levelOf(perks: Record<string, number>, id: string): number {
  const raw = perks[id] ?? 0;
  return Math.max(0, Math.min(getDef(id).maxLevel, Math.floor(raw)));
}

// Сколько эссенции уже вложено в древо
export function spentEssence(perks: Record<string, number>): number {
  let total = 0;
  for (const def of PERKS) {
    const level = levelOf(perks, def.id);
    for (let i = 0; i < level; i++) total += perkCost(def.id, i);
  }
  return total;
}

// Сколько эссенции свободно для трат
export function availableEssence(state: GameState): number {
  return Math.max(0, state.essence - spentEssence(state.perks));
}

// Чистая функция: не хватает эссенции или уровень максимальный — то же состояние
export function buyPerk(state: GameState, id: string): GameState {
  const def = getDef(id);
  const level = levelOf(state.perks, id);
  if (level >= def.maxLevel) return state;
  const cost = perkCost(id, level);
  if (availableEssence(state) < cost) return state;
  return { ...state, perks: { ...state.perks, [id]: level + 1 } };
}

// --- Эффекты перков: чистые формулы, их зовут tick и prestige ---
export function tapMultiplier(perks: Record<string, number>): number {
  return Math.pow(2, levelOf(perks, 'tap'));
}

export function offlineMultiplier(perks: Record<string, number>): number {
  return 1 + 0.25 * levelOf(perks, 'offline');
}

export function tapIncomeFraction(perks: Record<string, number>): number {
  return TAP_INCOME_FRACTION + 0.02 * levelOf(perks, 'fraction');
}

export function runeBonusSeconds(perks: Record<string, number>): number {
  return RUNE_BONUS_SECONDS + 15 * levelOf(perks, 'rune');
}

export function startGold(perks: Record<string, number>): number {
  return START_GOLD[levelOf(perks, 'start')] ?? 0;
}

// Строка «что даёт сейчас» для панели древа
export function perkEffectText(id: string, level: number): string {
  const perks = { [id]: level };
  switch (id) {
    case 'tap': return 'тап ×' + tapMultiplier(perks);
    case 'offline': return 'оффлайн ×' + offlineMultiplier(perks).toFixed(2);
    case 'start': {
      const gold = startGold(perks);
      return gold > 0 ? 'старт ' + formatNumber(new Decimal(gold)) : 'старт без золота';
    }
    case 'fraction': return Math.round(tapIncomeFraction(perks) * 100) + '% дохода за тап';
    case 'rune': return runeBonusSeconds(perks) + ' с дохода за руны';
    default: return '';
  }
}