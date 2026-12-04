import { ACHIEVEMENT_BONUS } from './constants';
import type { GameState } from './state';

export interface AchievementDef {
  id: string;
  name: string;
  desc: string;
  check: (s: GameState) => boolean;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-tap', name: 'Первый голос', desc: 'Разбудить круг первым тапом', check: (s) => s.stats.taps >= 1 },
  { id: 'taps-100', name: 'Сто ударов', desc: 'Сделать 100 тапов', check: (s) => s.stats.taps >= 100 },
  { id: 'taps-1000', name: 'Тысяча ударов', desc: 'Сделать 1000 тапов', check: (s) => s.stats.taps >= 1000 },
  { id: 'crit-10', name: 'Искра гнева', desc: 'Поймать 10 критов', check: (s) => s.stats.crits >= 10 },
  { id: 'first-buy', name: 'Первый слуга', desc: 'Купить первый генератор', check: (s) => Object.values(s.generators).some((n) => n > 0) },
  { id: 'ten-exile', name: 'Малый круг', desc: 'Довести Изгнанников до 10', check: (s) => (s.generators.exile ?? 0) >= 10 },
  { id: 'hundred-any', name: 'Сотня', desc: 'Купить 100 штук одного генератора', check: (s) => Object.values(s.generators).some((n) => n >= 100) },
  { id: 'rune-1', name: 'Дар Гебо', desc: 'Поймать блуждающую руну', check: (s) => s.stats.runes >= 1 },
  { id: 'rune-10', name: 'Ловец рун', desc: 'Поймать 10 рун', check: (s) => s.stats.runes >= 10 },
  { id: 'gold-1e6', name: 'Золотая жила', desc: 'Собрать 1.00e6 за всё время', check: (s) => s.totalAllTime.gte(1e6) },
  { id: 'gold-1e9', name: 'Миллиард пепла', desc: 'Собрать 1.00e9 за всё время', check: (s) => s.totalAllTime.gte(1e9) },
  { id: 'ascend-1', name: 'Круг угас', desc: 'Вознестись впервые', check: (s) => s.ascensions >= 1 },
  { id: 'ascend-5', name: 'Пять рассветов', desc: 'Вознестись 5 раз', check: (s) => s.ascensions >= 5 },
  { id: 'essence-25', name: 'Сгусток воли', desc: 'Накопить 25 эссенции', check: (s) => s.essence >= 25 },
  { id: 'all-gens', name: 'Полный круг', desc: 'Купить все 10 генераторов', check: (s) => Object.values(s.generators).filter((n) => n > 0).length >= 10 },
  { id: 'time-1h', name: 'Час у круга', desc: 'Провести в игре час', check: (s) => s.stats.playMs >= 3600000 },
];

export function achievementMultiplier(count: number): number {
  return 1 + ACHIEVEMENT_BONUS * count;
}

// Чистая функция: возвращает состояние с новыми достижениями и список открытых
export function checkAchievements(state: GameState): { state: GameState; unlocked: AchievementDef[] } {
  const unlocked = ACHIEVEMENTS.filter((a) => !state.achievements.includes(a.id) && a.check(state));
  if (unlocked.length === 0) return { state, unlocked };
  return {
    state: { ...state, achievements: [...state.achievements, ...unlocked.map((a) => a.id)] },
    unlocked,
  };
}