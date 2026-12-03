import type { GameState } from '../game/state';
import { PRESTIGE_BASE } from '../game/constants';
import {
  GENERATORS,
  type GeneratorDef,
  price,
  incomePerSec,
  unitIncome,
  milestoneInfo,
  isRevealed,
} from '../game/generators';
import { pendingEssence, nextEssenceAt, prestigeMultiplier } from '../game/prestige';
import { formatNumber, formatRate } from '../game/format';
import { runeSvg, SOUND_ON_SVG, SOUND_OFF_SVG } from './icons';

interface RowParts {
  button: HTMLButtonElement;
  name: HTMLElement;
  info: HTMLElement;
  cost: HTMLElement;
  barFill: HTMLElement;
}

interface Row extends RowParts {
  def: GeneratorDef;
}

function span(className: string): HTMLSpanElement {
  const el = document.createElement('span');
  el.className = className;
  return el;
}

// Одна строка списка: руна слева, название и описание, цена справа, тонкая полоска внизу
function buildRow(iconId: string, className: string): RowParts {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.hidden = true;

  const icon = span('gen-icon');
  icon.innerHTML = runeSvg(iconId);

  const main = span('gen-main');
  const name = span('gen-name');
  const info = span('gen-info');
  main.append(name, info);

  const cost = span('gen-price');

  const bar = span('gen-bar');
  const barFill = span('gen-bar-fill');
  bar.appendChild(barFill);

  button.append(icon, main, cost, bar);
  return { button, name, info, cost, barFill };
}

export function createGeneratorList(
  onBuy: (id: string) => boolean,
  onToggleSound: () => void,
  onAscend: () => void
) {
  const root = document.createElement('div');
  root.id = 'gen-list';

  // Шапка: доход слева, кнопка звука справа
  const header = document.createElement('div');
  header.className = 'gen-header';
  const incomeBox = span('gen-income-box');
  const incomeLabel = span('gen-income-label');
  incomeLabel.textContent = 'Доход';
  const income = span('gen-income');
  incomeBox.append(incomeLabel, income);
  const sound = document.createElement('button');
  sound.type = 'button';
  sound.className = 'gen-sound';
  sound.setAttribute('aria-label', 'Звук');
  header.append(incomeBox, sound);
  root.appendChild(header);

  const prestige = buildRow('prestige', 'gen prestige locked');
  prestige.button.dataset.action = 'ascend';
  prestige.name.textContent = 'Вознесение';
  root.appendChild(prestige.button);

  const rows: Row[] = GENERATORS.map((def) => {
    const parts = buildRow(def.id, 'gen locked');
    parts.button.dataset.id = def.id;
    root.appendChild(parts.button);
    return { def, ...parts };
  });

  // Короткая вспышка строки при удачной покупке
  function flash(button: HTMLElement): void {
    button.classList.remove('flash');
    void button.offsetWidth; // перезапуск анимации
    button.classList.add('flash');
  }
  root.addEventListener('animationend', (e) => {
    (e.target as HTMLElement).classList.remove('flash');
  });

  // Одно событие на весь список. click, а не pointerdown: при прокрутке пальцем ничего не срабатывает.
  root.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('button.gen-sound')) {
      onToggleSound();
      return;
    }
    const button = target.closest<HTMLButtonElement>('button.gen');
    if (!button) return;
    if (button.dataset.action === 'ascend') {
      if (!button.classList.contains('locked')) onAscend();
      return;
    }
    if (button.dataset.id && !button.classList.contains('teaser')) {
      if (onBuy(button.dataset.id)) flash(button);
    }
  });
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  document.body.appendChild(root);

  // Текст трогаем только если он изменился: лишние обновления DOM дорогие
  function setText(el: HTMLElement, text: string): void {
    if (el.textContent !== text) el.textContent = text;
  }

  function setBar(fill: HTMLElement, fraction: number): void {
    const width = Math.round(Math.min(1, Math.max(0, fraction)) * 100) + '%';
    if (fill.style.width !== width) fill.style.width = width;
  }

  let soundMuted: boolean | null = null;
  function setSoundIcon(muted: boolean): void {
    if (soundMuted === muted) return;
    soundMuted = muted;
    sound.innerHTML = muted ? SOUND_OFF_SVG : SOUND_ON_SVG;
    sound.setAttribute('aria-pressed', String(muted));
  }

  function updatePrestige(state: GameState): void {
    const gain = pendingEssence(state);
    const visible = gain >= 1 || state.essence > 0 || state.totalAllTime.gte(PRESTIGE_BASE / 10);
    prestige.button.hidden = !visible;
    if (!visible) return;

    const now = prestigeMultiplier(state.essence);
    const target = nextEssenceAt(state.essence);
    if (gain >= 1) {
      const after = prestigeMultiplier(state.essence + gain);
      setText(
        prestige.info,
        'Эссенция ' + state.essence + ' → ' + (state.essence + gain) +
          ', доход ×' + now.toFixed(1) + ' → ×' + after.toFixed(1)
      );
      setText(prestige.cost, '+' + gain);
    } else {
      setText(
        prestige.info,
        'Эссенция: ' + state.essence + ' (×' + now.toFixed(1) + ') · нужно всего: ' + formatNumber(target)
      );
      setText(prestige.cost, '—');
    }
    prestige.button.classList.toggle('locked', gain < 1);
    setBar(prestige.barFill, state.totalAllTime.div(target).toNumber());
  }

  function update(state: GameState): void {
    setText(income, formatRate(incomePerSec(state)) + '/с');
    setSoundIcon(state.settings.muted === true);
    updatePrestige(state);

    let teaserShown = false;
    for (const row of rows) {
      const id = row.def.id;
      const owned = state.generators[id] ?? 0;
      const cost = price(id, owned);

      if (!isRevealed(state, id)) {
        // Не открыто: показываем только одну строку-загадку, остальные скрыты
        if (teaserShown) {
          row.button.hidden = true;
          continue;
        }
        teaserShown = true;
        row.button.hidden = false;
        row.button.classList.add('teaser', 'locked');
        setText(row.name, '???');
        setText(row.info, 'Ещё не открыто');
        setText(row.cost, formatNumber(cost));
        continue;
      }

      const milestone = milestoneInfo(owned);
      row.button.hidden = false;
      row.button.classList.remove('teaser');
      row.button.classList.toggle('locked', state.gold.lt(cost));
      setText(row.name, row.def.name);
      setText(
        row.info,
        owned + ' шт. · +' + formatRate(unitIncome(id, owned)) + '/с' +
          (milestone.multiplier > 1 ? ' · ×' + milestone.multiplier : '')
      );
      setText(row.cost, formatNumber(cost));
      setBar(row.barFill, milestone.fraction);
    }
  }

  return { update };
}