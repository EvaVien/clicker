import './style.css';
import '@fontsource/unifrakturmaguntia/400.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/600.css';
import { createScene } from './render/scene';
import { bindInput } from './render/input';
import { playTap, playRune, playBuy, playAscend, playAchievement, setMuted } from './audio/synth';
import { createGeneratorList } from './ui/generators';
import { createSettings } from './ui/settings';
import { createConfirm } from './ui/confirm';
import { createToasts } from './ui/toast';
import { load, save } from './save/save';
import { tick, tap, tapGain, runeBonus, collectRune } from './game/tick';
import { buyMany, getBuyMode, nextBuyMode } from './game/generators';
import { ascend, pendingEssence } from './game/prestige';
import { checkAchievements } from './game/achievements';
import { formatNumber } from './game/format';
import { CRIT_MULT, CRIT_CHANCE, SAVE_INTERVAL_MS } from './game/constants';

const LIST_UPDATE_MS = 250;

// Заглушка поворота экрана живёт внутри сцены (ui/orientation.ts), здесь её заводить не нужно
const scene = createScene();
const confirmDialog = createConfirm();
const toasts = createToasts();

// Порядок фиксирован: загрузка (с миграцией) → тик с оффлайн-докруткой → первый кадр
let state = load(Date.now());
state = tick(state, Date.now());
setMuted(state.settings.muted === true);

let shown = '';
function updateNumber(): void {
  const text = formatNumber(state.gold);
  if (text !== shown) {
    shown = text;
    scene.setNumber(text);
  }
}

// Всплывающая цифра тапа следует за доходом: перерисовываем только при смене текста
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

function toggleSound(): void {
  const muted = state.settings.muted !== true;
  state = { ...state, settings: { ...state.settings, muted } };
  setMuted(muted);
  save(state); // настройка редкая, поэтому сохраняем сразу
  list.update(state);
}

function cycleBuyMode(): void {
  const buyMode = nextBuyMode(getBuyMode(state));
  state = { ...state, settings: { ...state.settings, buyMode } };
  save(state);
  list.update(state);
}

const settings = createSettings({
  getState: () => state,
  onToggleSound: toggleSound,
  confirm: confirmDialog.ask,
  onImport: (imported) => {
    state = tick(imported, Date.now()); // как при загрузке: доход за время, прошедшее с сохранения
    setMuted(state.settings.muted === true);
    shown = ''; // перерисовать главное число
    shownFloat = ''; // и всплывающую цифру тапа
    save(state);
    list.update(state);
  },
});

const list = createGeneratorList({
  onBuy: (id) => {
    const next = buyMany(state, id, getBuyMode(state));
    const bought = next !== state; // buyMany возвращает то же состояние, если золота не хватило
    state = next;
    if (bought) playBuy();
    list.update(state);
    return bought;
  },
  onToggleSound: toggleSound,
  onAscend: () => {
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
        state = ascend(state, Date.now());
        scene.ascendFeedback();
        save(state); // вознесение редкое и важное, поэтому сохраняем сразу
        list.update(state);
      },
    });
  },
  onOpenSettings: () => settings.open(),
  onCycleBuyMode: cycleBuyMode,
});
list.update(state);

bindInput(scene.canvas, (x, y) => {
  // Сначала проверяем руну: тап по ней — дар, а не обычный тап
  const rune = scene.runeHit(x, y);
  if (rune) {
    const bonus = runeBonus(state);
    state = collectRune(state);
    playRune();
    scene.bonusFeedback(rune.x, rune.y, '+' + formatNumber(bonus));
    return;
  }
  const crit = Math.random() < CRIT_CHANCE;
  playTap(crit); // звук первым: на нём рука чувствует задержку
  state = tap(state, crit);
  scene.tapFeedback(x, y, crit);
});

let lastListUpdate = 0;
function frame(): void {
  const now = performance.now();
  state = tick(state, Date.now());
  updateNumber();
  if (now - lastListUpdate >= LIST_UPDATE_MS) {
    const checked = checkAchievements(state);
    if (checked.unlocked.length > 0) {
      state = checked.state;
      playAchievement();
      for (const a of checked.unlocked) toasts.show(a.name, a.desc);
      save(state);
    }
    list.update(state);
    updateFloatTexts();
    lastListUpdate = now;
  }
  scene.render();
  requestAnimationFrame(frame);
}
frame();

// Готический шрифт подгружается лениво, после первого кадра.
// До этого цифры рисуются запасным шрифтом, потом число перерисовывается новым.
requestAnimationFrame(() => {
  document.fonts
    .load('160px UnifrakturMaguntia', '0123456789e.+')
    .then(() => {
      shown = '';
      shownFloat = '';
      updateFloatTexts();
    })
    .catch(() => {
      // шрифт не загрузился: остаётся запасной, игра работает как раньше
    });
});

setInterval(() => save(state), SAVE_INTERVAL_MS);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save(state);
});