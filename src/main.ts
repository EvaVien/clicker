import '@fontsource/unifrakturmaguntia/400.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/cormorant-garamond/600.css';
import './style.css';
import { createScene } from './render/scene';
import { bindInput } from './render/input';
import { playTap, setMuted } from './audio/synth';
import { createGeneratorList } from './ui/generators';
import { load, save } from './save/save';
import { tick, tap } from './game/tick';
import { buy } from './game/generators';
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

const list = createGeneratorList(
    (id) => {
    const next = buy(state, id);
    const bought = next !== state; // buy возвращает то же состояние, если золота не хватило
    state = next;
    list.update(state);
    return bought;
  },
  () => {
    const muted = state.settings.muted !== true;
    state = { ...state, settings: { ...state.settings, muted } };
    setMuted(muted);
    save(state); // настройка редкая, поэтому сохраняем сразу
    list.update(state);
  },
  () => {
    const gain = pendingEssence(state);
    if (gain < 1) return;
    const ok = window.confirm(
      'Вознесение\n\n' +
        'Золото и все генераторы будут сброшены.\n' +
        'Эссенция: +' + gain + ' (всего ' + (state.essence + gain) + '). Она навсегда увеличит доход.\n\n' +
        'Продолжить?'
    );
    if (!ok) return;
    state = ascend(state, Date.now());
    save(state); // вознесение редкое и важное, поэтому сохраняем сразу
    list.update(state);
  }
);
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