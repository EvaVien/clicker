import type { GameState } from '../game/state';
import { PRESTIGE_BASE, REVEAL_FRACTION } from '../game/constants';
import {
  GENERATORS,
  type GeneratorDef,
  type BuyMode,
  price,
  bulkPrice,
  purchaseCount,
  getBuyMode,
  incomePerSec,
  unitIncome,
  milestoneInfo,
  isRevealed,
} from '../game/generators';
import { pendingEssence, nextEssenceAt, prestigeMultiplier } from '../game/prestige';
import { achievementMultiplier } from '../game/achievements';
import { formatNumber, formatRate, formatDuration } from '../game/format';
import { runeSvg, tierTints } from './icons';

interface Handlers {
  onBuy: (id: string) => boolean;
  onAscend: () => void;
  onSetBuyMode: (mode: BuyMode) => void;
  onReveal: (id: string, name: string) => void; // ступень только что открылась
}

interface RowParts {
  button: HTMLButtonElement;
  name: HTMLElement;
  count: HTMLElement;
  mult: HTMLElement;
  gain: HTMLElement;
  note: HTMLElement;
  cost: HTMLElement;
  qty: HTMLElement;
  bar: HTMLElement;
  barFill: HTMLElement;
}

interface Row extends RowParts {
  def: GeneratorDef;
}

const BUY_OPTIONS: { mode: BuyMode; label: string }[] = [
  { mode: 1, label: '×1' },
  { mode: 10, label: '×10' },
  { mode: 100, label: '×100' },
  { mode: 'max', label: 'Макс' },
];

function span(className: string, text?: string): HTMLSpanElement {
  const el = document.createElement('span');
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function buildRow(id: string, className: string): RowParts {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.hidden = true;
  const tints = tierTints(id);
  button.style.setProperty('--tier', tints.base);
  button.style.setProperty('--tier-soft', tints.soft);
  button.style.setProperty('--tier-line', tints.line);
  button.style.setProperty('--tier-glow', tints.glow);

  const medal = span('gen-medal');
  const rune = span('gen-rune');
  rune.innerHTML = runeSvg(id, 24);
  const count = span('gen-count', '0');
  count.hidden = true;
  medal.append(rune, count);

  const main = span('gen-main');
  const top = span('gen-top');
  const name = span('gen-name');
  const mult = span('gen-mult', '×2');
  mult.hidden = true;
  top.append(name, mult);
  const info = span('gen-info');
  const gain = span('gen-gain');
  const note = span('gen-note');
  info.append(gain, note);
  const bar = span('gen-bar');
  const barFill = span('gen-bar-fill');
  bar.appendChild(barFill);
  main.append(top, info, bar);

  const buy = span('gen-buy');
  const cost = span('gen-cost');
  const qty = span('gen-qty', '×1');
  qty.hidden = true;
  buy.append(cost, qty);

  button.append(medal, main, buy);
  return { button, name, count, mult, gain, note, cost, qty, bar, barFill };
}

export function createGeneratorList(handlers: Handlers) {
  const scrim = document.createElement('div');
  scrim.id = 'sheet-scrim';
  scrim.hidden = true;
  document.body.appendChild(scrim);

  const root = document.createElement('div');
  root.id = 'gen-list';

  const top = document.createElement('div');
  top.className = 'sheet-top';
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'sheet-handle';
  handle.setAttribute('aria-label', 'Развернуть магазин');
  handle.setAttribute('aria-expanded', 'false');
  handle.appendChild(span('sheet-grip'));
  const brand = span('sheet-brand', 'Пепельный Круг');

  const header = document.createElement('div');
  header.className = 'gen-header';
  const incomeBox = span('gen-income-box');
  incomeBox.append(span('gen-income-label', 'Доход'));
  const incomeEl = span('gen-income', '0.0/с');
  incomeBox.appendChild(incomeEl);
  const buyRow = document.createElement('div');
  buyRow.className = 'gen-buy-row';
  buyRow.setAttribute('role', 'group');
  buyRow.setAttribute('aria-label', 'Сколько штук покупать за раз');
  const buyButtons = BUY_OPTIONS.map((option) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gen-buy-opt';
    button.textContent = option.label;
    button.dataset.mode = String(option.mode);
    buyRow.appendChild(button);
    return { mode: option.mode, button };
  });
  header.append(incomeBox, buyRow);
  top.append(handle, brand, header);
  root.appendChild(top);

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
  document.body.appendChild(root);

  // Открытие ступени — награда. Первый проход только запоминает уже открытые,
  // чтобы загрузка сейва не взорвалась тостами; дальше каждый переход празднуем.
  const everRevealed = new Set<string>();
  let revealWatchReady = false;

  // Шторка: тянем за ручку вверх — разворачивается, вниз или тап — сворачивается
  let expanded = false;
  function setExpanded(value: boolean): void {
    if (expanded === value) return;
    expanded = value;
    root.classList.toggle('expanded', value);
    scrim.hidden = !value;
    handle.setAttribute('aria-expanded', String(value));
    handle.setAttribute('aria-label', value ? 'Свернуть магазин' : 'Развернуть магазин');
  }
  scrim.addEventListener('click', () => setExpanded(false));

  let dragY = 0;
  let dragging = false;
  let moved = false;
  handle.addEventListener('pointerdown', (e) => {
    dragging = true;
    moved = false;
    dragY = e.clientY;
    handle.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  handle.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    if (Math.abs(e.clientY - dragY) > 6) moved = true;
  });
  handle.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    const dy = e.clientY - dragY;
    if (!moved) setExpanded(!expanded);
    else setExpanded(dy < 0);
  });
  handle.addEventListener('pointercancel', () => {
    dragging = false;
  });

  function restart(button: HTMLElement, className: string): void {
    button.classList.remove('flash', 'deny');
    void button.offsetWidth;
    button.classList.add(className);
  }
  root.addEventListener('animationend', (e) => {
    (e.target as HTMLElement).classList.remove('flash', 'deny', 'ping');
  });

  root.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    const opt = target.closest<HTMLButtonElement>('button.gen-buy-opt');
    if (opt) {
      const raw = opt.dataset.mode;
      const mode: BuyMode = raw === 'max' ? 'max' : raw === '10' ? 10 : raw === '100' ? 100 : 1;
      handlers.onSetBuyMode(mode);
      return;
    }
    if (target.closest('button.sheet-handle')) return;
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

  function setText(el: HTMLElement, text: string): void {
    if (el.textContent !== text) el.textContent = text;
  }
  function setBar(fill: HTMLElement, fraction: number): void {
    const width = Math.round(Math.min(1, Math.max(0, fraction)) * 100) + '%';
    if (fill.style.width !== width) fill.style.width = width;
  }

  let shownMode: string | null = null;
  function setBuyButtons(mode: BuyMode): void {
    const key = String(mode);
    if (shownMode === key) return;
    shownMode = key;
    for (const item of buyButtons) {
      const active = item.mode === mode;
      item.button.classList.toggle('active', active);
      item.button.setAttribute('aria-pressed', String(active));
    }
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
    prestige.count.hidden = true;
    prestige.qty.hidden = true;
    if (gain >= 1) {
      const after = prestigeMultiplier(state.essence + gain);
      setText(prestige.gain, '+' + gain + ' эссенции');
      setText(prestige.note, '· доход станет ×' + after.toFixed(1));
      setText(prestige.cost, 'Вознестись');
      prestige.button.classList.remove('saving');
      prestige.button.classList.add('ready');
      prestige.bar.hidden = false;
      setBar(prestige.barFill, 1);
    } else {
      setText(prestige.gain, 'Копится');
      setText(prestige.note, '· ещё ' + formatNumber(target.sub(state.totalThisRun)));
      setText(prestige.cost, '—');
      prestige.button.classList.add('saving');
      prestige.button.classList.remove('ready');
      prestige.bar.hidden = false;
      setBar(prestige.barFill, state.totalThisRun.div(target).toNumber());
    }
    prestige.button.classList.toggle('locked', gain < 1);
    prestige.button.style.order = gain >= 1 ? '0' : '99';
  }

  function update(state: GameState): void {
    const mode = getBuyMode(state);
    setText(incomeEl, formatRate(incomePerSec(state)) + '/с');
    setBuyButtons(mode);
    updatePrestige(state);
    // Общий множитель один на весь список: эссенция и достижения
    const globalMult =
      prestigeMultiplier(state.essence) * achievementMultiplier(state.achievements.length);
    const newlyRevealed: string[] = [];
    let teaserShown = false;
    for (const row of rows) {
      const id = row.def.id;
      const owned = state.generators[id] ?? 0;
      const revealedNow = isRevealed(state, id);
      if (revealedNow && !everRevealed.has(id)) {
        everRevealed.add(id);
        if (revealWatchReady) newlyRevealed.push(id);
      }
      if (!revealedNow) {
        if (teaserShown) {
          row.button.hidden = true;
          continue;
        }
        teaserShown = true;
        row.button.hidden = false;
        row.button.classList.add('teaser', 'locked');
        row.button.classList.remove('saving');
        setText(row.name, '???');
        row.count.hidden = true;
        row.mult.hidden = true;
        row.qty.hidden = true;
        const need = price(id, 0).mul(REVEAL_FRACTION);
        setText(row.gain, 'Сокрыто');
        setText(row.note, '· откроется при ' + formatNumber(need));
        setText(row.cost, formatNumber(price(id, 0)));
        row.bar.hidden = false;
        setBar(row.barFill, state.totalAllTime.div(need).toNumber());
        continue;
      }
      const count = purchaseCount(state, id, mode);
      const cost = bulkPrice(id, owned, count);
      const affordable = state.gold.gte(cost);
      const milestone = milestoneInfo(owned);
      // Прирост считаем только по этой ступени: доход остальных не меняется.
      // Вехи, эссенция и достижения учтены — результат тот же, что при полном пересчёте.
      const delta = unitIncome(id, owned + count)
        .mul(owned + count)
        .sub(unitIncome(id, owned).mul(owned))
        .mul(globalMult);
      row.button.hidden = false;
      row.button.classList.remove('teaser');
      row.button.classList.toggle('locked', !affordable);
      row.button.classList.toggle('saving', !affordable);
      setText(row.name, row.def.name);
      setText(row.count, String(owned));
      row.count.hidden = owned === 0;
      setText(row.mult, '×' + milestone.multiplier);
      row.mult.hidden = milestone.multiplier <= 1;
      setText(row.gain, '+' + formatRate(delta) + '/с');
      if (affordable) {
        const seconds = delta.gt(0) ? cost.div(delta).toNumber() : Infinity;
        setText(
          row.note,
          seconds < 365 * 24 * 3600 ? '· окупится ' + formatDuration(seconds * 1000) : ''
        );
      } else {
        setText(row.note, '· не хватает ' + formatNumber(cost.sub(state.gold)));
      }
      setText(row.cost, formatNumber(cost));
      setText(row.qty, '×' + count);
      row.qty.hidden = mode === 1;
      row.bar.hidden = false;
      setBar(row.barFill, affordable ? milestone.fraction : state.gold.div(cost).toNumber());
    }
    // Одна новая ступень — праздник; несколько сразу (загрузка кода) — тихая синхронизация.
    if (newlyRevealed.length === 1) {
      const id = newlyRevealed[0] ?? '';
      const row = rows.find((item) => item.def.id === id);
      if (row) {
        handlers.onReveal(row.def.id, row.def.name);
        restart(row.button, 'ping');
      }
    }
    revealWatchReady = true;
  }

  function focusRow(id: string): void {
    const row = rows.find((item) => item.def.id === id);
    if (!row) return;
    setExpanded(true);
    window.setTimeout(() => {
      row.button.scrollIntoView({ block: 'center', behavior: 'smooth' });
      restart(row.button, 'ping');
    }, 300);
  }

  return { update, expand: () => setExpanded(true), focusRow };
}