import { ACHIEVEMENT_BONUS } from './constants';
import { GENERATORS } from './generators';
import type { GameState } from './state';

export interface Achievement {
  id: string;
  name: string;
  desc: string;
  test: (state: GameState) => boolean;
}

// Счётчики берём только по известным ступеням: мусор в коде сейва не должен считать прогресс.
// GENERATORS используется внутри функций, а не на верхнем уровне — так круг импортов безопасен.
function ownedCounts(state: GameState): number[] {
  return GENERATORS.map((def) => state.generators[def.id] ?? 0);
}

function totalOwned(state: GameState): number {
  return ownedCounts(state).reduce((a, b) => a + b, 0);
}

function maxOwned(state: GameState): number {
  const counts = ownedCounts(state);
  return counts.length ? Math.max(...counts) : 0;
}

function perkLevels(state: GameState): number {
  return Object.values(state.perks).reduce((a, b) => a + b, 0);
}

// id достижений никогда не меняются: сейвы хранят именно их. Менять можно только name/desc.
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-tap', name: 'Первое касание', desc: 'Тапнуть по кругу', test: (s) => s.stats.taps >= 1 },
  { id: 'taps-100', name: 'Сотня касаний', desc: '100 тапов по кругу', test: (s) => s.stats.taps >= 100 },
  { id: 'taps-1000', name: 'Тысяча касаний', desc: '1 000 тапов по кругу', test: (s) => s.stats.taps >= 1000 },
  { id: 'taps-10000', name: 'Недремлющая рука', desc: '10 000 тапов по кругу', test: (s) => s.stats.taps >= 10000 },
  { id: 'taps-100000', name: 'Рука из пепла', desc: '100 000 тапов по кругу', test: (s) => s.stats.taps >= 100000 },
  { id: 'crit-10', name: 'Десять искр', desc: '10 критических тапов', test: (s) => s.stats.crits >= 10 },
  { id: 'crit-100', name: 'Сотня искр', desc: '100 критических тапов', test: (s) => s.stats.crits >= 100 },
  { id: 'first-buy', name: 'Первая ступень', desc: 'Купить первого генератора', test: (s) => totalOwned(s) >= 1 },
  { id: 'ten-exile', name: 'Десять изгнанников', desc: '10 Изгнанников', test: (s) => (s.generators.exile ?? 0) >= 10 },
  { id: 'hundred-any', name: 'Сотня одной ступени', desc: '100 штук одного генератора', test: (s) => maxOwned(s) >= 100 },
  { id: 'three-hundred-any', name: 'Три сотни одной ступени', desc: '300 штук одного генератора', test: (s) => maxOwned(s) >= 300 },
  { id: 'rune-1', name: 'Первая руна', desc: 'Поймать блуждающую руну', test: (s) => s.stats.runes >= 1 },
  { id: 'rune-10', name: 'Десять рун', desc: 'Поймать 10 блуждающих рун', test: (s) => s.stats.runes >= 10 },
  { id: 'rune-50', name: 'Ловец рун', desc: 'Поймать 50 блуждающих рун', test: (s) => s.stats.runes >= 50 },
  { id: 'rune-200', name: 'Голод по рунам', desc: 'Поймать 200 блуждающих рун', test: (s) => s.stats.runes >= 200 },
  { id: 'ascend-1', name: 'Первый пепел', desc: 'Вознестись впервые', test: (s) => s.ascensions >= 1 },
  { id: 'ascend-5', name: 'Пять пеплов', desc: '5 вознесений', test: (s) => s.ascensions >= 5 },
  { id: 'ascend-20', name: 'Двадцать пеплов', desc: '20 вознесений', test: (s) => s.ascensions >= 20 },
  { id: 'essence-25', name: 'Четверть сотни эссенции', desc: 'Накопить 25 эссенции', test: (s) => s.essence >= 25 },
  { id: 'essence-100', name: 'Сотня эссенции', desc: 'Накопить 100 эссенции за все вознесения', test: (s) => s.essence >= 100 },
  { id: 'perk-10', name: 'Древо в цвету', desc: '10 уровней в древе эссенции', test: (s) => perkLevels(s) >= 10 },
  { id: 'all-gens', name: 'Полный круг', desc: 'Купить все 10 ступеней', test: (s) => ownedCounts(s).every((n) => n > 0) },
  { id: 'time-1h', name: 'Час у круга', desc: 'Провести час в игре (без оффлайна)', test: (s) => s.stats.playMs >= 3600000 },
  { id: 'time-10h', name: 'Десять часов у круга', desc: 'Провести 10 часов в игре (без оффлайна)', test: (s) => s.stats.playMs >= 36000000 },
  { id: 'gold-1e6', name: 'Миллион в пепле', desc: 'Собрать 1.00M золота за всё время', test: (s) => s.totalAllTime.gte(1e6) },
  { id: 'gold-1e9', name: 'Миллиард в пепле', desc: 'Собрать 1.00B золота за всё время', test: (s) => s.totalAllTime.gte(1e9) },
  { id: 'gold-1e12', name: 'Триллион во тьме', desc: 'Собрать 1.00T золота за всё время', test: (s) => s.totalAllTime.gte(1e12) },
  { id: 'gold-1e15', name: 'Квадриллион пепла', desc: 'Собрать 1.00Qa золота за всё время', test: (s) => s.totalAllTime.gte(1e15) },
];

export function achievementMultiplier(count: number): number {
  return 1 + ACHIEVEMENT_BONUS * count;
}

// Чистая функция: если ничего не открылось, возвращается то же состояние без изменений.
export function checkAchievements(state: GameState): { state: GameState; unlocked: Achievement[] } {
  const unlocked: Achievement[] = [];
  for (const a of ACHIEVEMENTS) {
    if (!state.achievements.includes(a.id) && a.test(state)) unlocked.push(a);
  }
  if (unlocked.length === 0) return { state, unlocked };
  return {
    state: { ...state, achievements: [...state.achievements, ...unlocked.map((a) => a.id)] },
    unlocked,
  };
}