import './style.css';
import '@fontsource/unifrakturmaguntia/400.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/600.css';
import { createScene } from './render/scene';
import { bindInput } from './render/input';
import { playTap, setMuted } from './audio/synth';
import { createGeneratorList } from './ui/generators';
import { createSettings } from './ui/settings';
import { load, save } from './save/save';
import { tick, tap } from './game/tick';
import { buyMany, getBuyMode, nextBuyMode } from './game/generators';
import { ascend, pendingEssence } from './game/prestige';
import { formatNumber } from './game/format';
import { TAP_GOLD, CRIT_MULT, CRIT_CHANCE, SAVE_INTERVAL_MS } from './game/constants';

const LIST_UPDATE_MS = 250;

const scene = createScene();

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
  onImport: (imported) => {
    state = tick(imported, Date.now()); // как при загрузке: доход за время, прошедшее с сохранения
    setMuted(state.settings.muted === true);
    shown = ''; // перерисовать главное число
    save(state);
    list.update(state);
  },
});

const list = createGeneratorList({
  onBuy: (id) => {
    const next = buyMany(state, id, getBuyMode(state));
    const bought = next !== state; // buyMany возвращает то же состояние, если золота не хватило
    state = next;
    list.update(state);
    return bought;
  },
  onToggleSound: toggleSound,
  onAscend: () => {
    const gain = pendingEssence(state);
    if (gain < 1) return;
        const ok = window.confirm(
      'Круг угаснет.\n\n' +
        'Золото и всё построенное будет утрачено.\n' +
        'Эссенция: +' + gain + ' (всего ' + (state.essence + gain) + ') навсегда усилит доход.\n\n' +
        'Вознестись?'
    );
    if (!ok) return;
    state = ascend(state, Date.now());
    save(state); // вознесение редкое и важное, поэтому сохраняем сразу
    list.update(state);
  },
  onOpenSettings: () => settings.open(),
  onCycleBuyMode: cycleBuyMode,
});
list.update(state);

scene.setFloatText('+' + TAP_GOLD);
scene.setCritFloatText('+' + TAP_GOLD * CRIT_MULT);

bindInput(scene.canvas, (x, y) => {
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
    list.update(state);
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
      shown = ''; // заставляет перерисовать главное число новым шрифтом
      scene.setFloatText('+' + TAP_GOLD);
      scene.setCritFloatText('+' + TAP_GOLD * CRIT_MULT);
    })
    .catch(() => {
      // шрифт не загрузился: остаётся запасной, игра работает как раньше
    });
});

setInterval(() => save(state), SAVE_INTERVAL_MS);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save(state);
});