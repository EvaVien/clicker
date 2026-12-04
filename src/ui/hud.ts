import type { GameState } from '../game/state';
import { GENERATORS, isRevealed, price } from '../game/generators';
import { REVEAL_FRACTION } from '../game/constants';
import { pendingEssence, nextEssenceAt, prestigeMultiplier } from '../game/prestige';
import { availableEssence } from '../game/perks';
import { ACHIEVEMENTS } from '../game/achievements';
import { formatNumber } from '../game/format';
import {
  SOUND_ON_SVG,
  SOUND_OFF_SVG,
  GEAR_SVG,
  STAR_SVG,
  TARGET_SVG,
  runeSvg,
} from './icons';

export type SettingsTab = 'stats' | 'ach' | 'save';

export interface GoalTarget {
  kind: 'ascend' | 'row';
  id: string | null;
}

interface Handlers {
  onToggleSound: () => void;
  onOpenSettings: (tab?: SettingsTab) => void;
  onOpenPerks: () => void;
  onAscend: () => void;
  onGoal: (target: GoalTarget) => void;
}

function span(className: string, text?: string): HTMLSpanElement {
  const el = document.createElement('span');
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function iconButton(className: string, label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.setAttribute('aria-label', label);
  return button;
}

// Верхняя панель: эссенция и достижения слева, звук и настройки справа.
// Чип эссенции теперь виден всегда: это вход в древо, и новичку полезно видеть валюту заранее.
export function createHud(handlers: Handlers) {
  const root = document.createElement('div');
  root.id = 'hud';

  const left = span('hud-group');
  const essenceChip = document.createElement('button');
  essenceChip.type = 'button';
  essenceChip.className = 'chip chip-essence';
  essenceChip.setAttribute('aria-label', 'Древо эссенции');
  const essenceIcon = span('chip-icon');
  essenceIcon.innerHTML = runeSvg('prestige', 15);
  const essenceValue = span('chip-value', '0');
  const essenceSub = span('chip-sub', '×1.0');
  essenceChip.append(essenceIcon, essenceValue, essenceSub);

  const achChip = document.createElement('button');
  achChip.type = 'button';
  achChip.className = 'chip chip-ach';
  achChip.setAttribute('aria-label', 'Достижения');
  const achIcon = span('chip-icon');
  achIcon.innerHTML = STAR_SVG;
  const achValue = span('chip-value', '0/' + ACHIEVEMENTS.length);
  achChip.append(achIcon, achValue);
  left.append(essenceChip, achChip);

  const right = span('hud-group');
  const sound = iconButton('icon-btn', 'Звук');
  const gear = iconButton('icon-btn', 'Настройки');
  gear.innerHTML = GEAR_SVG;
  right.append(sound, gear);

  root.append(left, right);
  document.body.appendChild(root);

  // Полоса цели
  const goal = document.createElement('button');
  goal.type = 'button';
  goal.id = 'goal';
  const goalRow = span('goal-row');
  const goalIcon = span('goal-icon');
  goalIcon.innerHTML = TARGET_SVG;
  const goalLabel = span('goal-label', 'Цель');
  const goalText = span('goal-text', '—');
  const goalPct = span('goal-pct', '0%');
  goalRow.append(goalIcon, goalLabel, goalText, goalPct);
  const goalBar = span('goal-bar');
  const goalFill = span('goal-bar-fill');
  goalBar.appendChild(goalFill);
  goal.append(goalRow, goalBar);
  document.body.appendChild(goal);

  essenceChip.addEventListener('click', () => handlers.onOpenPerks());
  achChip.addEventListener('click', () => handlers.onOpenSettings('ach'));
  gear.addEventListener('click', () => handlers.onOpenSettings());
  sound.addEventListener('click', () => handlers.onToggleSound());

  let target: GoalTarget = { kind: 'row', id: null };
  goal.addEventListener('click', () => {
    if (target.kind === 'ascend') handlers.onAscend();
    else if (target.id) handlers.onGoal(target);
  });

  function setText(el: HTMLElement, text: string): void {
    if (el.textContent !== text) el.textContent = text;
  }

  let soundMuted: boolean | null = null;
  let goalKind: string | null = null;

  function update(state: GameState): void {
    const muted = state.settings.muted === true;
    if (soundMuted !== muted) {
      soundMuted = muted;
      sound.innerHTML = muted ? SOUND_OFF_SVG : SOUND_ON_SVG;
      sound.setAttribute('aria-pressed', String(muted));
      sound.classList.toggle('off', muted);
    }

    // Чип показывает свободную эссенцию (которую можно тратить в древе),
    // а множитель рядом — от всей заработанной
    setText(essenceValue, String(availableEssence(state)));
    setText(essenceSub, '×' + prestigeMultiplier(state.essence).toFixed(1));
    setText(achValue, state.achievements.length + '/' + ACHIEVEMENTS.length);

    const gain = pendingEssence(state);
    let kind: 'ascend' | 'unlock' | 'essence';
    let text: string;
    let fraction: number;
    let id: string | null = null;
    if (gain >= 1) {
      kind = 'ascend';
      text = 'Вознесение готово · +' + gain + ' эссенции';
      fraction = 1;
    } else {
      const next = GENERATORS.find((def) => !isRevealed(state, def.id));
      if (next) {
        kind = 'unlock';
        id = next.id;
        const need = price(next.id, 0).mul(REVEAL_FRACTION);
        text = 'Новая ступень · ' + formatNumber(need) + ' всего';
        fraction = state.totalAllTime.div(need).toNumber();
      } else {
        kind = 'essence';
        const need = nextEssenceAt(gain + 1);
        text = 'Эссенция · ещё ' + formatNumber(need.sub(state.totalThisRun));
        fraction = state.totalThisRun.div(need).toNumber();
      }
    }
    target = kind === 'ascend' ? { kind: 'ascend', id: null } : { kind: 'row', id };
    const clamped = Math.min(1, Math.max(0, fraction));
    setText(goalText, text);
    setText(goalPct, Math.round(clamped * 100) + '%');
    const width = Math.round(clamped * 100) + '%';
    if (goalFill.style.width !== width) goalFill.style.width = width;
    if (goalKind !== kind) {
      goalKind = kind;
      goal.dataset.kind = kind;
      goalIcon.innerHTML = kind === 'ascend' ? runeSvg('prestige', 16) : TARGET_SVG;
    }
  }

  return { update };
}