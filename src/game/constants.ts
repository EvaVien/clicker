export const SAVE_VERSION = 8;
export const SAVE_INTERVAL_MS = 10_000;
export const PRICE_GROWTH = 1.15;
export const TAP_GOLD = 1;

// Тап даёт 5% дохода в секунду (но не меньше TAP_GOLD) — кликер остаётся кликером
export const TAP_INCOME_FRACTION = 0.05;

// Крит решается снаружи (в main.ts), чтобы game/ оставался чистым и тестируемым
export const CRIT_CHANCE = 0.1;
export const CRIT_MULT = 5;

// Вехи: при таком количестве купленных штук одного генератора его доход удваивается
export const MILESTONES = [10, 25, 50, 100, 150, 200];
// После 200 вехи продолжаются каждые 100 штук: 300, 400, 500… жила не заканчивается
export const MILESTONE_STEP = 100;

// Строка генератора открывается, когда за всё время собрано столько долей его цены
export const REVEAL_FRACTION = 0.5;

// Вознесение: эссенция считается от золота, собранного за текущий забег (totalThisRun)
export const PRESTIGE_BASE = 1e9;  // столько золота за забег = PRESTIGE_GAIN эссенции
export const PRESTIGE_GAIN = 5;    // первое полноценное вознесение ≈ ×2 к доходу
export const PRESTIGE_BONUS = 0.2; // каждая эссенция даёт +20% к доходу навсегда
// Блуждающая руна: бонус = столько секунд дохода, но не меньше минимума
export const RUNE_BONUS_SECONDS = 45;
export const RUNE_MIN_BONUS = 50;
// Достижения: каждое открытое даёт +2% к доходу навсегда
export const ACHIEVEMENT_BONUS = 0.02;

// Оффлайн: круг копит доход максимум за 12 часов отсутствия, дальше золото рассыпается в пепел
export const OFFLINE_CAP_MS = 12 * 60 * 60 * 1000;
// Экран «С возвращением» показываем, если тебя не было хотя бы минуту
export const WELCOME_MIN_MS = 60_000;
// Комбо рун: окно в мс, максимум уровней, бонус за уровень
export const COMBO_WINDOW_MS = 30_000;
export const COMBO_MAX = 5;
export const COMBO_BONUS = 0.25; // +25% к бонусу руны за каждый уровень комбо
// Интервалы появления руны: обычный редкий и частый внутри цепочки комбо (аудит 3.1)
export const RUNE_GAP_MIN_MS = 75_000;
export const RUNE_GAP_MAX_MS = 150_000;
export const RUNE_CHAIN_MIN_MS = 10_000;
export const RUNE_CHAIN_MAX_MS = 20_000;