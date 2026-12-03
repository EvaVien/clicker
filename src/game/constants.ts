export const SAVE_VERSION = 2;
export const SAVE_INTERVAL_MS = 10_000;
export const PRICE_GROWTH = 1.15;
export const TAP_GOLD = 1;

// Крит решается снаружи (в main.ts), чтобы game/ оставался чистым и тестируемым
export const CRIT_CHANCE = 0.1;
export const CRIT_MULT = 5;

// Вехи: при таком количестве купленных штук одного генератора его доход удваивается
export const MILESTONES = [10, 25, 50, 100, 150, 200];

// Строка генератора открывается, когда за всё время собрано столько долей его цены
export const REVEAL_FRACTION = 0.5;


// Вознесение: эссенция считается от totalAllTime (всего собрано за всё время)
export const PRESTIGE_BASE = 1e8 // при таком totalAllTime положена 1 эссенция
export const PRESTIGE_BONUS = 0.2; // каждая эссенция даёт +20% к доходу навсегда