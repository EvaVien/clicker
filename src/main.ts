import './style.css';
import { createScene } from './render/scene';
import { bindInput } from './render/input';
import { playTap } from './audio/synth';
import { createGeneratorList } from './ui/generators';
import { load, save } from './save/save';
import { tick, tap } from './game/tick';
import { buy } from './game/generators';
import { formatNumber } from './game/format';
import { TAP_GOLD, CRIT_MULT, CRIT_CHANCE, SAVE_INTERVAL_MS } from './game/constants';

const LIST_UPDATE_MS = 250;

const scene = createScene();

// Порядок фиксирован: загрузка (с миграцией) → тик с оффлайн-докруткой → первый кадр
let state = load(Date.now());
state = tick(state, Date.now());

let shown = '';
function updateNumber(): void {
  const text = formatNumber(state.gold);
  if (text !== shown) {
    shown = text;
    scene.setNumber(text);
  }
}

const list = createGeneratorList((id) => {
  state = buy(state, id);
  list.update(state);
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

setInterval(() => save(state), SAVE_INTERVAL_MS);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save(state);
});