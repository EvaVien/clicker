import type { GameState } from '../game/state';
import { PRESTIGE_BASE, REVEAL_FRACTION } from '../game/constants';
import {
  GENERATORS,
  type GeneratorDef,
  price,
  bulkPrice,
  purchaseCount,
  getBuyMode,
  incomePerSec,
  milestoneInfo,
  isRevealed,
} from '../game/generators';
import { pendingEssence, nextEssenceAt, prestigeMultiplier } from '../game/prestige';
import { formatNumber, formatRate, formatDuration } from '../game/format';
import { runeSvg, SOUND_ON_SVG, SOUND_OFF_SVG, GEAR_SVG } from './icons';

interface Handlers {
  onBuy: (id: string) => boolean; // true, если покупка состоялась
  onToggleSound: () => void;
  onAscend: () => void;
  onOpenSettings: () => void;
  onCycleBuyMode: () => void;
}

interface RowParts {
  button: HTMLButtonElement;
  name: HTMLElement;
  owned: HTMLElement;
  mult: HTMLElement;
  info: HTMLElement;
  cost: HTMLElement;
  count: HTMLElement;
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

// Строка: руна слева; название, количество и веха; ниже — что даёт покупка; справа цена и сколько штук
function buildRow(iconId: string, className: string): RowParts {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.hidden = true;

  const icon = span('gen-icon');
  icon.innerHTML = runeSvg(iconId);

  const main = span('gen-main');
  const top = span('gen-top');
  const name = span('gen-name');
  const owned = span('gen-owned');
  const mult = span('gen-mult');
  mult.hidden = true;
  top.append(name, owned, mult);
  const info = span('gen-info');
  main.append(top, info);

  const buyBox = span('gen-buy-box');
  const cost = span('gen-price');
  const count = span('gen-count');
  count.hidden = true;
  buyBox.append(cost, count);

  const bar = span('gen-bar');
  const barFill = span('gen-bar-fill');
  bar.appendChild(barFill);

  button.append(icon, main, buyBox, bar);
  return { button, name, owned, mult, info, cost, count, barFill };
}

function iconButton(className: string, label: string): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.setAttribute('aria-label', label);
  return button;
}

export function createGeneratorList(handlers: Handlers) {
  const root = document.createElement('div');
  root.id = 'gen-list';

  // Шапка: доход слева, справа выбор количества, настройки и звук
  const header = document.createElement('div');
  header.className = 'gen-header';
  const incomeBox = span('gen-income-box');
  const incomeLabel = span('gen-income-label');
  incomeLabel.textContent = 'Доход';
  const incomeEl = span('gen-income');
  incomeBox.append(incomeLabel, incomeEl);

  const buyButton = iconButton('gen-buy', 'Сколько штук покупать за раз');
  const gear = iconButton('gen-gear', 'Настройки');
  gear.innerHTML = GEAR_SVG;
  const sound = iconButton('gen-sound', 'Звук');
  const actions = span('gen-actions');
  actions.append(buyButton, gear, sound);
  header.append(incomeBox, actions);
  root.appendChild(header);

  const prestige = buildRow('prestige', 'gen prestige locked');
  prestige.button.dataset.action = 'ascend';
  prestige.name.textContent = 'Вознесение';
  prestige.owned.hidden = true;
  prestige.count.hidden = true;
  root.appendChild(prestige.button);

  const rows: Row[] = GENERATORS.map((def) => {
    const parts = buildRow(def.id, 'gen locked');
    parts.button.dataset.id = def.id;
    root.appendChild(parts.button);
    return { def, ...parts };
  });

  // Вспышка при удачной покупке, короткое покачивание при нехватке золота
  function restart(button: HTMLElement, className: string): void {
    button.classList.remove('flash', 'deny');
    void button.offsetWidth; // перезапуск анимации
    button.classList.add(className);
  }
  root.addEventListener('animationend', (e) => {
    (e.target as HTMLElement).classList.remove('flash', 'deny');
  });

  // Одно событие на весь список. click, а не pointerdown: при прокрутке пальцем ничего не срабатывает.
  root.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('button.gen-sound')) {
      handlers.onToggleSound();
      return;
    }
    if (target.closest('button.gen-gear')) {
      handlers.onOpenSettings();
      return;
    }
    if (target.closest('button.gen-buy')) {
      handlers.onCycleBuyMode();
      return;
    }
    const button = target.closest<HTMLButtonElement>('button.gen');
    if (!button) return;
    if (button.dataset.action === 'ascend') {
      if (button.classList.contains('locked')) restart(button, 'deny');
      else handlers.onAscend();
      return;
    }
    if (button.dataset.id && !button.classList.contains('teaser')) {
      if (handlers.onBuy(button.dataset.id)) restart(button, 'flash');
      else restart(button, 'deny');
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
    const visible = gain >= 1 || state.essence > 0 || state.totalThisRun.gte(PRESTIGE_BASE / 50);
    prestige.button.hidden = !visible;
    if (!visible) return;

    const now = prestigeMultiplier(state.essence);
    const target = nextEssenceAt(gain + 1);
    setText(prestige.mult, '×' + now.toFixed(1));
    prestige.mult.hidden = false;

    if (gain >= 1) {
      const after = prestigeMultiplier(state.essence + gain);
      setText(prestige.info, '+' + gain + ' эссенции · станет ×' + after.toFixed(1));
      setText(prestige.cost, '+' + gain);
      prestige.button.classList.remove('saving');
      setBar(prestige.barFill, 1);
    } else {
      setText(
        prestige.info,
        'До следующей: ' + formatNumber(target.sub(state.totalThisRun)) + ' за забег'
      );
      setText(prestige.cost, '—');
      prestige.button.classList.add('saving');
      setBar(prestige.barFill, state.totalThisRun.div(target).toNumber());
    }
    prestige.button.classList.toggle('locked', gain < 1);
  }

  function update(state: GameState): void {
    const mode = getBuyMode(state);
    const baseIncome = incomePerSec(state);
    setText(incomeEl, formatRate(baseIncome) + '/с');
    setText(buyButton, mode === 'max' ? 'Макс' : '×' + mode);
    setSoundIcon(state.settings.muted === true);
    updatePrestige(state);

    let teaserShown = false;
    for (const row of rows) {
      const id = row.def.id;
      const owned = state.generators[id] ?? 0;

      if (!isRevealed(state, id)) {
        // Не открыто: показываем только одну строку-загадку, остальные скрыты
        if (teaserShown) {
          row.button.hidden = true;
          continue;
        }
        teaserShown = true;
        row.button.hidden = false;
        row.button.classList.add('teaser', 'locked');
        row.button.classList.remove('saving');
        setText(row.name, '???');
        row.owned.hidden = true;
        row.mult.hidden = true;
        row.count.hidden = true;
        setText(
          row.info,
          'Откроется: ' + formatNumber(price(id, 0).mul(REVEAL_FRACTION)) + ' за всё время'
        );
        setText(row.cost, formatNumber(price(id, 0)));
        continue;
      }

      const count = purchaseCount(state, id, mode);
      const cost = bulkPrice(id, owned, count);
      const affordable = state.gold.gte(cost);
      const milestone = milestoneInfo(owned);
      // Прирост считаем тем же incomePerSec: учтены вехи, эссенция и достижения
      const nextIncome = incomePerSec({
        ...state,
        generators: { ...state.generators, [id]: owned + count },
      });
      const delta = nextIncome.sub(baseIncome);

      row.button.hidden = false;
      row.button.classList.remove('teaser');
      row.button.classList.toggle('locked', !affordable);
      row.button.classList.toggle('saving', !affordable);
      setText(row.name, row.def.name);
      setText(row.owned, owned + ' шт.');
      row.owned.hidden = false;
      setText(row.mult, '×' + milestone.multiplier);
      row.mult.hidden = milestone.multiplier <= 1;

      let info = '+' + formatRate(delta) + '/с';
      if (affordable) {
        const seconds = delta.gt(0) ? cost.div(delta).toNumber() : Infinity;
        if (seconds < 365 * 24 * 3600) info += ' · окупится ' + formatDuration(seconds * 1000);
      } else {
        info += ' · не хватает ' + formatNumber(cost.sub(state.gold));
      }
      setText(row.info, info);

      setText(row.cost, formatNumber(cost));
      setText(row.count, '×' + count);
      row.count.hidden = mode === 1;
      // Полоска: пока копим — прогресс накопления, когда можем купить — прогресс до вехи
      setBar(row.barFill, affordable ? milestone.fraction : state.gold.div(cost).toNumber());
    }
  }

  return { update };
}