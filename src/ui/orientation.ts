// Портрет-only. На iPhone запретить поворот системы нельзя, поэтому в низкой горизонтали
// показываем заглушку и ставим отрисовку на паузу. Правило без pointer: работает и в режимe
// устройства на ноутбуке, где触摸 не эмулируется.
const QUERY = '(orientation: landscape) and (max-height: 560px)';

export function createOrientationGuard() {
  const touch =
    window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;

  const overlay = document.createElement('div');
  overlay.id = 'orientation';
  overlay.hidden = true;

  const card = document.createElement('div');
  card.className = 'orientation-card';

  const shape = document.createElement('div');
  shape.className = 'orientation-phone';

  const title = document.createElement('h2');
  title.className = 'orientation-title';
  title.textContent = touch ? 'Поверни телефон' : 'Окно слишком низкое';

  const text = document.createElement('p');
  text.className = 'orientation-text';
  text.textContent = touch
    ? 'Круг живёт только в портрете. Верни телефон вертикально — игра продолжится с того же места.'
    : 'Разверни окно браузера повыше: круг живёт в портрете. Игра продолжится с того же места.';

  card.append(shape, title, text);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  const query = window.matchMedia(QUERY);
  let blocked = false;

  function apply(): void {
    blocked = query.matches;
    overlay.hidden = !blocked;
  }
  apply();
  query.addEventListener('change', apply);

  return {
    isBlocked: () => blocked,
  };
}