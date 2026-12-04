import type { GameState } from '../game/state';

const DESKTOP_QUERY = '(min-width: 900px) and (min-height: 600px)';

// Подсказка новичку: живёт, пока не сделано ни одного тапа, и исчезает навсегда после первого.
// Не перехватывает касания (pointer-events: none) — тап сквозь неё попадает в круг.
// Стили собраны из переменных дизайн-системы, поэтому style.css не меняется.
export function createHint() {
  const el = document.createElement('div');
  el.id = 'tap-hint';
  el.style.cssText =
    'position:fixed;z-index:4;display:none;flex-direction:column;align-items:center;gap:2px;' +
    'transform:translateX(-50%);padding:9px 18px;background:rgba(14,17,23,0.9);' +
    'border:1px solid var(--gold-line);border-radius:999px;color:var(--gold-bright);' +
    'font-family:var(--font-display);font-size:19px;font-weight:600;text-align:center;' +
    'pointer-events:none;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);' +
    'box-shadow:0 0 24px rgba(232,182,76,0.2);';
  const title = document.createElement('span');
  title.textContent = 'Тапни по кругу';
  title.style.whiteSpace = 'nowrap';
  const sub = document.createElement('span');
  sub.textContent = 'каждый тап приносит золото';
  sub.style.cssText =
    'color:var(--bone-3);font-family:var(--font-ui);font-size:11px;font-weight:500;white-space:nowrap;';
  el.append(title, sub);
  document.body.appendChild(el);

  const desktop = window.matchMedia(DESKTOP_QUERY);
  function place(): void {
    if (desktop.matches) {
      el.style.left = 'calc((100% - var(--column-w)) / 2)';
      el.style.bottom = '76px';
    } else {
      el.style.left = '50%';
      el.style.bottom = 'calc(var(--sheet-h) + 62px)';
    }
  }
  place();
  desktop.addEventListener('change', place);

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  let anim: Animation | null = null;
  let shown = false;

  function applyMotion(): void {
    anim?.cancel();
    anim = null;
    if (shown && !calm.matches) {
      anim = el.animate(
        [
          { transform: 'translateX(-50%) translateY(0)' },
          { transform: 'translateX(-50%) translateY(-6px)' },
          { transform: 'translateX(-50%) translateY(0)' },
        ],
        { duration: 2200, iterations: Infinity, easing: 'ease-in-out' }
      );
    }
  }
  calm.addEventListener('change', applyMotion);

  function setShown(value: boolean): void {
    if (shown === value) return;
    shown = value;
    el.style.display = value ? 'flex' : 'none';
    applyMotion();
  }

  function update(state: GameState): void {
    setShown(state.stats.taps === 0);
  }

  return { update };
}