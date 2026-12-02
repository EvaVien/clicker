import Decimal from 'break_infinity.js';
import type { GameState } from '../game/state';
import { GENERATORS, price, incomePerSec } from '../game/generators';
import { formatNumber, formatRate } from '../game/format';

// Высота списка как доля видимой области (visualViewport, а не window.innerHeight)
const LIST_HEIGHT_FRACTION = 0.36;

interface Row {
  id: string;
  baseIncome: number;
  button: HTMLButtonElement;
  info: HTMLElement;
  cost: HTMLElement;
}

export function createGeneratorList(onBuy: (id: string) => void) {
  const root = document.createElement('div');
  root.id = 'gen-list';

  const income = document.createElement('div');
  income.className = 'gen-income';
  root.appendChild(income);

  const rows: Row[] = GENERATORS.map((def) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gen locked';
    button.dataset.id = def.id;

    const main = document.createElement('span');
    main.className = 'gen-main';
    const name = document.createElement('span');
    name.className = 'gen-name';
    name.textContent = def.name;
    const info = document.createElement('span');
    info.className = 'gen-info';
    main.append(name, info);

    const cost = document.createElement('span');
    cost.className = 'gen-price';

    button.append(main, cost);
    root.appendChild(button);
    return { id: def.id, baseIncome: def.baseIncome, button, info, cost };
  });

  // Одно событие на весь список. click, а не pointerdown: при прокрутке пальцем покупка не срабатывает.
  root.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button.gen');
    if (button?.dataset.id) onBuy(button.dataset.id);
  });
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  document.body.appendChild(root);

  function layout(): void {
    const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
    root.style.height = Math.floor(viewportHeight * LIST_HEIGHT_FRACTION) + 'px';
  }
  window.addEventListener('resize', layout);
  window.visualViewport?.addEventListener('resize', layout);
  layout();

  // Текст трогаем только если он изменился: лишние обновления DOM дорогие
  function setText(el: HTMLElement, text: string): void {
    if (el.textContent !== text) el.textContent = text;
  }

  function update(state: GameState): void {
    setText(income, 'Доход: ' + formatRate(incomePerSec(state)) + '/с');
    for (const row of rows) {
      const owned = state.generators[row.id] ?? 0;
      const cost = price(row.id, owned);
      setText(row.info, '+' + formatRate(new Decimal(row.baseIncome)) + '/с · куплено: ' + owned);
      setText(row.cost, formatNumber(cost));
      row.button.classList.toggle('locked', state.gold.lt(cost));
    }
  }

  return { update };
}