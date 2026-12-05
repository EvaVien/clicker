import Decimal from 'break_infinity.js';
import type { GameState } from '../game/state';
import { PERKS, type PerkDef, perkCost, perkEffectText, availableEssence } from '../game/perks';
import { UPGRADES, type UpgradeDef, hasUpgrade, isUnlocked } from '../game/upgrades';
import { prestigeMultiplier } from '../game/prestige';
import { formatNumber } from '../game/format';
import { runeSvg, CLOSE_SVG } from './icons';

interface Options {
  getState: () => GameState;
  onBuy: (id: string) => boolean;
  onBuyUpgrade: (id: string) => boolean;
}

const DESKTOP_QUERY = '(min-width: 900px) and (min-height: 600px)';

export function createPerksPanel(options: Options) {
  const overlay = document.createElement('div');
  overlay.id = 'perks';
  overlay.style.cssText =
    'position:fixed;inset:0;z-index:10;display:none;justify-content:center;background:rgba(6,7,10,0.78);';

  const desktop = window.matchMedia(DESKTOP_QUERY);
  function align(): void {
    overlay.style.alignItems = desktop.matches ? 'center' : 'flex-end';
    overlay.style.padding = desktop.matches ? '24px' : '0';
  }
  align();
  desktop.addEventListener('change', align);

  const card = document.createElement('div');
  card.className = 'settings-card';

  const head = document.createElement('div');
  head.className = 'settings-head';
  const title = document.createElement('h2');
  title.className = 'settings-title';
  title.textContent = 'Древо эссенции';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'settings-close';
  close.setAttribute('aria-label', 'Закрыть');
  close.innerHTML = CLOSE_SVG;
  head.append(title, close);

  const summary = document.createElement('p');
  summary.className = 'settings-text';

  const list = document.createElement('div');
  list.className = 'ach-list';

  const upHeader = document.createElement('div');
  upHeader.className = 'settings-section';
  upHeader.textContent = 'Улучшения за золото';

  const upNote = document.createElement('p');
  upNote.className = 'settings-text';
  upNote.textContent = 'Одноразовые. Открываются по мере игры, покупаются золотом и остаются навсегда.';

  const upList = document.createElement('div');
  upList.className = 'ach-list';

  const body = document.createElement('div');
  body.className = 'settings-body';
  body.append(summary, list, upHeader, upNote, upList);

  card.append(head, body);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  interface Row {
    def: PerkDef;
    cell: HTMLElement;
    effect: HTMLElement;
    fill: HTMLElement;
    button: HTMLButtonElement;
    level: HTMLElement;
  }

  const rows: Row[] = PERKS.map((def) => {
    const cell = document.createElement('div');
    cell.className = 'ach-card';
    const icon = document.createElement('span');
    icon.className = 'ach-icon';
    icon.innerHTML = runeSvg(def.rune, 18);
    const main = document.createElement('div');
    main.className = 'ach-body';
    const name = document.createElement('div');
    name.className = 'ach-name';
    name.textContent = def.name;
    const desc = document.createElement('div');
    desc.className = 'ach-desc';
    desc.textContent = def.desc;
    const effect = document.createElement('div');
    effect.className = 'ach-desc';
    const bar = document.createElement('span');
    bar.className = 'ach-bar';
    const fill = document.createElement('span');
    fill.className = 'ach-bar-fill';
    bar.appendChild(fill);
    main.append(name, desc, effect, bar);
    const side = document.createElement('span');
    side.style.cssText = 'display:flex;flex-direction:column;align-items:flex-end;gap:4px;';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'settings-btn primary';
    button.dataset.perk = def.id;
    button.style.cssText = 'width:auto;margin:0;padding:8px 12px;font-size:13px;min-width:74px;';
    const level = document.createElement('span');
    level.className = 'ach-state';
    side.append(button, level);
    cell.append(icon, main, side);
    list.appendChild(cell);
    return { def, cell, effect, fill, button, level };
  });

  interface UpRow {
    def: UpgradeDef;
    cell: HTMLElement;
    effect: HTMLElement;
    button: HTMLButtonElement;
    state: HTMLElement;
  }

  const upRows: UpRow[] = UPGRADES.map((def) => {
    const cell = document.createElement('div');
    cell.className = 'ach-card';
    const icon = document.createElement('span');
    icon.className = 'ach-icon';
    icon.innerHTML = runeSvg('forge', 18);
    const main = document.createElement('div');
    main.className = 'ach-body';
    const name = document.createElement('div');
    name.className = 'ach-name';
    name.textContent = def.name;
    const desc = document.createElement('div');
    desc.className = 'ach-desc';
    desc.textContent = def.desc;
    const effect = document.createElement('div');
    effect.className = 'ach-desc';
    main.append(name, desc, effect);
    const side = document.createElement('span');
    side.style.cssText = 'display:flex;flex-direction:column;align-items:flex-end;gap:4px;';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'settings-btn primary';
    button.dataset.upg = def.id;
    button.style.cssText = 'width:auto;margin:0;padding:8px 12px;font-size:13px;min-width:86px;';
    const state = document.createElement('span');
    state.className = 'ach-state';
    side.append(button, state);
    cell.append(icon, main, side);
    upList.appendChild(cell);
    return { def, cell, effect, button, state };
  });

  function setText(el: HTMLElement, text: string): void {
    if (el.textContent !== text) el.textContent = text;
  }

  let opened = false;

  function update(state: GameState): void {
    if (!opened) return;
    const available = availableEssence(state);
    setText(
      summary,
      'Доступно ' + available + ' ✦ · доход ×' + prestigeMultiplier(state.essence).toFixed(1) +
        '. Множитель растёт от всей эссенции — траты в древе его не уменьшают.'
    );

    for (const row of rows) {
      const level = state.perks[row.def.id] ?? 0;
      const maxed = level >= row.def.maxLevel;
      row.cell.classList.toggle('open', maxed);
      setText(row.effect, 'Сейчас: ' + perkEffectText(row.def.id, level));
      const width = Math.round((level / row.def.maxLevel) * 100) + '%';
      if (row.fill.style.width !== width) row.fill.style.width = width;
      row.button.style.display = maxed ? 'none' : 'flex';
      setText(row.level, maxed ? 'Макс' : 'ур. ' + level + '/' + row.def.maxLevel);
      if (!maxed) {
        const cost = perkCost(row.def.id, level);
        const affordable = available >= cost;
        setText(row.button, cost + ' ✦');
        row.button.disabled = !affordable;
        row.button.classList.toggle('primary', affordable);
        row.button.style.opacity = affordable ? '1' : '0.45';
      }
    }

    for (const row of upRows) {
      const bought = hasUpgrade(state, row.def.id);
      const unlocked = isUnlocked(state, row.def);
      row.cell.classList.toggle('open', bought);
      row.button.style.display = bought || !unlocked ? 'none' : 'flex';
      setText(row.state, bought ? '✓' : unlocked ? '' : 'Закрыто');
      setText(row.effect, bought ? 'Куплено навсегда' : unlocked ? 'Доступно сейчас' : 'Откроется: ' + row.def.hint);
      if (!bought && unlocked) {
        const affordable = state.gold.gte(new Decimal(row.def.cost));
        setText(row.button, formatNumber(new Decimal(row.def.cost)));
        row.button.disabled = !affordable;
        row.button.classList.toggle('primary', affordable);
        row.button.style.opacity = affordable ? '1' : '0.45';
      }
    }
  }

  list.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-perk]');
    if (!button || button.disabled) return;
    const id = button.dataset.perk;
    if (id && options.onBuy(id)) update(options.getState());
  });

  upList.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-upg]');
    if (!button || button.disabled) return;
    const id = button.dataset.upg;
    if (id && options.onBuyUpgrade(id)) update(options.getState());
  });

  function open(): void {
    opened = true;
    overlay.style.display = 'flex';
    update(options.getState());
  }
  function closePanel(): void {
    opened = false;
    overlay.style.display = 'none';
  }

  close.addEventListener('click', closePanel);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closePanel();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && opened) closePanel();
  });

  return { open, update };
}