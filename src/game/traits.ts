import { CRIT_CHANCE } from './constants';
import type { GameState } from './state';

// Черты ступеней: сила растёт на 25 / 100 / 300 штук.
// До 25 множители = 1, поэтому ранняя игра и старые тесты не меняются.
export const TRAIT_THRESHOLDS = [25, 100, 300] as const;

export function tiersFor(owned: number): number {
  if (owned >= 300) return 3;
  if (owned >= 100) return 2;
  if (owned >= 25) return 1;
  return 0;
}

const t = (s: GameState, id: string): number => tiersFor(s.generators[id] ?? 0);

export function tapTraitMult(s: GameState): number {
  return (1 + 0.15 * t(s, 'exile')) * (1 + 0.25 * t(s, 'abyss'));
}
export function runeTraitMult(s: GameState): number {
  return 1 + 0.12 * t(s, 'circle');
}
export function offlineTraitMult(s: GameState): number {
  return 1 + 0.2 * t(s, 'vault');
}
export function critTraitChance(s: GameState): number {
  return Math.min(0.6, CRIT_CHANCE + 0.03 * t(s, 'altar'));
}

export const TRAIT_META: Record<string, { name: string }> = {
  exile: { name: 'Печать изгнания' },
  digger: { name: 'Жила старателя' },
  altar: { name: 'Дым алтаря' },
  forge: { name: 'Клеймо кузницы' },
  vault: { name: 'Глубокие полки' },
  circle: { name: 'Голос рун' },
  bastion: { name: 'Стены бастиона' },
  obelisk: { name: 'Обелиск памяти' },
  rift: { name: 'Разлом связей' },
  abyss: { name: 'Дар бездны' },
  necropolis: { name: 'Некрополь' },
  heart: { name: 'Сердце пепла' },
};

// Короткая строка «что даёт сейчас» для строки магазина
export function traitText(id: string, tiers: number): string {
  switch (id) {
    case 'exile': return 'тап ×' + (1 + 0.15 * tiers).toFixed(2);
    case 'abyss': return 'тап ×' + (1 + 0.25 * tiers).toFixed(2);
    case 'digger': return 'ранние ×' + (1 + 0.3 * tiers).toFixed(2);
    case 'forge': return 'средние ×' + (1 + 0.12 * tiers).toFixed(2);
    case 'vault': return 'оффлайн ×' + (1 + 0.2 * tiers).toFixed(2);
    case 'circle': return 'руны ×' + (1 + 0.12 * tiers).toFixed(2);
    case 'altar': return 'крит +' + 3 * tiers + '%';
    case 'bastion': return 'доход ×' + (1 + 0.05 * tiers).toFixed(2);
    case 'obelisk': return 'доход ×' + (1 + 0.08 * tiers).toFixed(2);
    case 'necropolis': return 'доход ×' + (1 + 0.1 * tiers).toFixed(2);
    case 'heart': return 'доход ×' + (1 + 0.15 * tiers).toFixed(2);
    case 'rift': return '+' + 2 * tiers + '% за зрелую ступень';
    default: return '';
  }
}