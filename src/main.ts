import './style.css';
import '@fontsource/unifrakturmaguntia/400.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/600.css';
import { createScene } from './render/scene';
import { bindInput } from './render/input';
import { playTap, playRune, playBuy, playAscend, playAchievement, setMuted } from './audio/synth';
import { createGeneratorList } from './ui/generators';
import { createHud } from './ui/hud';
import { createSettings } from './ui/settings';
import { createPerksPanel } from './ui/perks';
import { createConfirm } from './ui/confirm';
import { createToasts } from './ui/toast';
import { createHint } from './ui/hint';
import { exportCode, load, save, syncFingerprint, forceBackup } from './save/save';
import { cloudKey, syncSave, CLOUD_PUSH_MS } from './save/cloud';
import { tick, tap, tapGain, runeBonus, collectRune, offlineGain, runeGapFor, dropRuneChain } from './game/tick';
import { buyMany, getBuyMode, type BuyMode } from './game/generators';
import { buyPerk } from './game/perks';
import { createComboIndicator } from './ui/combo';
import { ascend, pendingEssence } from './game/prestige';
import { checkAchievements } from './game/achievements';
import { formatNumber, formatDuration } from './game/format';
import { CRIT_MULT, SAVE_INTERVAL_MS, OFFLINE_CAP_MS, WELCOME_MIN_MS } from './game/constants';
import { critTraitChance } from './game/traits';
import { buyUpgrade, upgradeCritBonus } from './game/upgrades';

const LIST_UPDATE_MS = 250;
// Доход считается по настоящим часам, поэтому тик не нужен каждый кадр: 10 раз в секунду хватает
const TICK_MS = 100;
// Главное число — это текстура 1024×256. Каждый её пересчёт заново загружает ~1 МБ в видеочип,
// поэтому пассивный рост обновляем 12 раз в секунду, а на тап и покупку — сразу.
const NUMBER_MS = 80;

const scene = createScene();
const confirmDialog = createConfirm();
const toasts = createToasts();
const hint = createHint();
const combo = createComboIndicator();

let state = load(Date.now());
// Оффлайн-итог запоминаем ДО тика: тик начислит золото и сдвинет lastUpdate
const welcome = offlineGain(state, Date.now());
state = tick(state, Date.now());
setMuted(state.settings.muted === true);
// Интервал рун диктует игра: цепочка комбо даёт частые руны, пропуск сбрасывает цепочку
scene.setRuneTiming(
  () => runeGapFor(state, Date.now()),
  () => {
    state = dropRuneChain(state);
  }
);

// Короткая вибрация на Android; iOS её просто игнорирует
function buzz(pattern: number | number[]): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // не поддерживается — ничего страшного
  }
}

let shown = '';
let lastNumberAt = -1e9;
function updateNumber(force = false): void {
  const now = performance.now();
  if (!force && now - lastNumberAt < NUMBER_MS) return;
  lastNumberAt = now;
  const text = formatNumber(state.gold);
  if (text !== shown) {
    shown = text;
    scene.setNumber(text);
  }
}

let shownFloat = '';
function updateFloatTexts(): void {
  const gain = tapGain(state);
  const text = '+' + formatNumber(gain);
  if (text === shownFloat) return;
  shownFloat = text;
  scene.setFloatText(text);
  scene.setCritFloatText('+' + formatNumber(gain.mul(CRIT_MULT)));
}
updateFloatTexts();

function refreshChrome(): void {
  list.update(state);
  hud.update(state);
  perksPanel.update(state);
  combo.update(state, Date.now());
  hint.update(state);
  updateNumber(true);
}

function toggleSound(): void {
  const muted = state.settings.muted !== true;
  state = { ...state, settings: { ...state.settings, muted } };
  setMuted(muted);
  save(state);
  refreshChrome();
}

function setBuyMode(mode: BuyMode): void {
  if (getBuyMode(state) === mode) return;
  state = { ...state, settings: { ...state.settings, buyMode: mode } };
  save(state);
  refreshChrome();
}

// Облако: отправляем сейв, если ключ привязан. Пустой сейв не затирает облако —
// защита на случай, если локальные данные повредились и загрузился чистый лист.
function pushCloud(keepalive = false): void {
  if (cloudKey() === null) return;
  if (state.totalAllTime.lte(0) && state.stats.taps === 0) return;
  void syncSave(exportCode(state), syncFingerprint(state), keepalive);
}

function requestAscend(): void {
  const gain = pendingEssence(state);
  if (gain < 1) return;
  confirmDialog.ask({
    title: 'Круг угаснет',
    text:
      'Золото и всё построенное будет утрачено.\n' +
      'Эссенция: +' + gain + ' (всего ' + (state.essence + gain) + ') навсегда усилит доход.',
    okLabel: 'Вознестись',
    cancelLabel: 'Остаться',
    onOk: () => {
      playAscend();
      buzz([14, 40, 22]);
      state = ascend(state, Date.now());
      scene.ascendFeedback();
      save(state);
      pushCloud();
      refreshChrome();
    },
  });
}

const settings = createSettings({
  getState: () => state,
  onToggleSound: toggleSound,
  confirm: confirmDialog.ask,
  onImport: (imported) => {
    forceBackup(); // копия текущего прогресса ДО замены (FND-007)
    state = tick(imported, Date.now());
    setMuted(state.settings.muted === true);
    shown = '';
    shownFloat = '';
    save(state);
    pushCloud();
    refreshChrome();
  },
});

const perksPanel = createPerksPanel({
  getState: () => state,
  onBuy: (id) => {
    const next = buyPerk(state, id);
    const bought = next !== state;
    state = next;
    if (bought) {
      playBuy();
      buzz(6);
      save(state);
      pushCloud();
    }
    refreshChrome();
        updateFloatTexts(); // перк тапа меняет всплывающую цифру сразу
    return bought;
  },
  onBuyUpgrade: (id) => {
    const next = buyUpgrade(state, id);
    const bought = next !== state;
    state = next;
    if (bought) {
      playBuy();
      buzz(6);
      save(state);
      pushCloud();
    }
    refreshChrome();
    updateFloatTexts();
    return bought;
  },
});

const list = createGeneratorList({
  onBuy: (id) => {
    const next = buyMany(state, id, getBuyMode(state));
    const bought = next !== state;
    state = next;
    if (bought) {
      playBuy();
      buzz(6);
    }
    refreshChrome();
    return bought;
  },
  onAscend: requestAscend,
  onSetBuyMode: setBuyMode,
  onReveal: (_id, name) => {
    // Открытие ступени — маленькая награда: звук, тост и вспышка строки
    playAchievement();
    buzz(10);
    toasts.show('Новая ступень', name);
  },
});

const hud = createHud({
  onToggleSound: toggleSound,
  onOpenSettings: (tab) => settings.open(tab),
  onOpenPerks: () => perksPanel.open(),
  onAscend: requestAscend,
  onGoal: (target) => {
    if (target.id) list.focusRow(target.id);
    else list.expand();
  },
});

refreshChrome();
scene.relayout();

// «С возвращением»: игрок должен видеть, что круг собрал без него — это главный крючок idle-игры
if (welcome.awayMs >= WELCOME_MIN_MS && welcome.gain.gt(0)) {
  const capped = welcome.awayMs > welcome.paidMs;
  confirmDialog.ask({
    title: 'С возвращением',
    rune: 'circle',
    text:
      'Тебя не было ' + formatDuration(welcome.awayMs) + '.\n' +
      'Круг собрал +' + formatNumber(welcome.gain) + ' золота.' +
      (capped
        ? '\nКруг хранит доход не дольше ' + formatDuration(OFFLINE_CAP_MS) + ' — остальное рассыпалось в пепел.'
        : ''),
    okLabel: 'Продолжить',
    hideCancel: true,
    onOk: () => {},
  });
}

bindInput(scene.canvas, (x, y) => {
  const rune = scene.runeHit(x, y);
  if (rune) {
    const bonus = runeBonus(state);
    state = collectRune(state, Date.now());
    scene.scheduleRune(); // следующая руна: 10–20 с в цепочке, иначе редкая
    playRune();
    buzz(20);
    scene.bonusFeedback(rune.x, rune.y, '+' + formatNumber(bonus));
    updateNumber(true);
    return;
  }
  const crit = Math.random() < critTraitChance(state) + upgradeCritBonus(state);
  playTap(crit);
  if (crit) buzz(12);
  state = tap(state, crit);
  scene.tapFeedback(x, y, crit);
  updateNumber(true); // отклик на тап не ждёт: число меняется в тот же кадр
  hint.update(state); // первый тап гасит подсказку сразу
});

let lastListUpdate = -1e9;
let lastTickAt = -1e9;
function frame(): void {
  const now = performance.now();
  if (now - lastTickAt >= TICK_MS) {
    state = tick(state, Date.now());
    lastTickAt = now;
  }
  updateNumber();
  if (now - lastListUpdate >= LIST_UPDATE_MS) {
    const checked = checkAchievements(state);
    if (checked.unlocked.length > 0) {
      state = checked.state;
      playAchievement();
      for (const a of checked.unlocked) toasts.show(a.name, a.desc);
      save(state);
    }
    refreshChrome();
    updateFloatTexts();
    lastListUpdate = now;
  }
  scene.render();
  requestAnimationFrame(frame);
}
frame();

requestAnimationFrame(() => {
  document.fonts
    .load('160px UnifrakturMaguntia', '0123456789e.+KMBT')
    .then(() => {
      shown = '';
      shownFloat = '';
      updateFloatTexts();
      updateNumber(true);
      // Шрифты могли изменить высоту верхней панели — пересчитываем место кольца
      scene.relayout();
    })
    .catch(() => {
      // шрифт не загрузился: остаётся запасной
    });
});

function persist(): void {
  save(state);
}
setInterval(persist, SAVE_INTERVAL_MS);
setInterval(() => pushCloud(), CLOUD_PUSH_MS);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) persist();
});
// iOS при выгрузке приложения может не дать visibilitychange доехать — страхуемся.
// keepalive позволяет отправке в облако доехать даже после закрытия вкладки.
window.addEventListener('pagehide', () => {
  persist();
  pushCloud(true);
});
window.addEventListener('beforeunload', persist);

// Офлайн-оболочка включается только в боевой сборке: в dev она мешала бы обновлению модулей
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const register = (): void => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // не зарегистрировался — игра просто работает без офлайна
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);
}