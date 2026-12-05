import type { GameState } from '../game/state';
import { COMBO_WINDOW_MS } from '../game/constants';

// Индикатор комбо рун: появляется при комбо ≥ 2, показывает уровень и таймер.
// Не перехватывает тапы (pointer-events: none) — клики проходят сквозь.
export function createComboIndicator() {
  const el = document.createElement('div');
  el.id = 'combo';
  el.style.cssText =
    'position:fixed;top:80px;left:50%;transform:translateX(-50%);z-index:5;' +
    'display:none;flex-direction:column;align-items:center;gap:2px;pointer-events:none;';
  
  const label = document.createElement('span');
  label.style.cssText =
    'font-family:var(--font-display);font-size:17px;font-weight:600;' +
    'color:var(--gold-bright);text-shadow:0 0 12px rgba(232,182,76,0.6);white-space:nowrap;';
  
  const timer = document.createElement('span');
  timer.style.cssText =
    'font-family:var(--font-ui);font-size:11px;color:var(--bone-3);white-space:nowrap;';
  
  el.append(label, timer);
  document.body.appendChild(el);
  
  let shown = false;
  
  function update(state: GameState, now: number): void {
    const combo = state.comboCount ?? 0;
    const lastAt = state.comboLastAt ?? 0;
    const remaining = Math.max(0, COMBO_WINDOW_MS - (now - lastAt));
    
    if (combo <= 1 || remaining <= 0) {
      if (shown) {
        el.style.display = 'none';
        shown = false;
      }
      return;
    }
    
    shown = true;
    el.style.display = 'flex';
    label.textContent = 'Комбо ×' + combo;
    timer.textContent = (remaining / 1000).toFixed(1) + ' с';
  }
  
  return { update };
}