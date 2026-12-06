import { saveError } from '../save/save';
import type { GameState } from '../game/state';
import { exportCode, importCode, restoreBackup } from '../save/save';
import {
  cloudKey,
  cloudStatus,
  enableCloud,
  isValidKey,
  linkCloud,
  pullSave,
  pushSave,
  unlinkCloud,
  deleteCloud,

} from '../save/cloud';
import { formatNumber, formatRate, formatDuration } from '../game/format';
import { GENERATORS, incomePerSec } from '../game/generators';
import { prestigeMultiplier } from '../game/prestige';
import { ACHIEVEMENTS, achievementMultiplier } from '../game/achievements';
import { CLOSE_SVG, COPY_SVG, LOCK_SVG, CHECK_SVG } from './icons';
import type { ConfirmRequest } from './confirm';
import type { SettingsTab } from './hud';

interface SettingsOptions {
  getState: () => GameState;
  onToggleSound: () => void;
  onImport: (state: GameState) => void;
  confirm: (request: ConfirmRequest) => void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Прогресс достижения: видно, сколько осталось, а не только «закрыто».
// Счётчики — только по известным ступеням, как и в самих достижениях.
function progressFor(id: string, s: GameState): { fraction: number; label: string } {
  const owned = GENERATORS.map((def) => s.generators[def.id] ?? 0);
  const total = owned.reduce((a, b) => a + b, 0);
  const maxOwned = owned.length ? Math.max(...owned) : 0;
  const kinds = owned.filter((n) => n > 0).length;
  const pair = (cur: number, target: number): { fraction: number; label: string } => ({
    fraction: target > 0 ? cur / target : 0,
    label: Math.min(cur, target) + ' / ' + target,
  });
  switch (id) {
    case 'first-tap': return pair(s.stats.taps, 1);
    case 'taps-100': return pair(s.stats.taps, 100);
    case 'taps-1000': return pair(s.stats.taps, 1000);
    case 'taps-10000': return pair(s.stats.taps, 10000);
    case 'taps-100000': return pair(s.stats.taps, 100000);
    case 'crit-10': return pair(s.stats.crits, 10);
    case 'crit-100': return pair(s.stats.crits, 100);
    case 'first-buy': return pair(total > 0 ? 1 : 0, 1);
    case 'ten-exile': return pair(s.generators.exile ?? 0, 10);
    case 'hundred-any': return pair(maxOwned, 100);
    case 'three-hundred-any': return pair(maxOwned, 300);
    case 'rune-1': return pair(s.stats.runes, 1);
    case 'rune-10': return pair(s.stats.runes, 10);
    case 'rune-50': return pair(s.stats.runes, 50);
    case 'rune-200': return pair(s.stats.runes, 200);
    case 'ascend-1': return pair(s.ascensions, 1);
    case 'ascend-5': return pair(s.ascensions, 5);
    case 'ascend-20': return pair(s.ascensions, 20);
    case 'essence-25': return pair(s.essence, 25);
    case 'essence-100': return pair(s.essence, 100);
    case 'perk-10': return pair(Object.values(s.perks).reduce((a, b) => a + b, 0), 10);
    case 'all-gens': return pair(kinds, GENERATORS.length);
    case 'time-1h': return {
      fraction: s.stats.playMs / 3600000,
      label: formatDuration(Math.min(s.stats.playMs, 3600000)) + ' / 1 ч',
    };
    case 'time-10h': return {
      fraction: s.stats.playMs / 36000000,
      label: formatDuration(Math.min(s.stats.playMs, 36000000)) + ' / 10 ч',
    };
    case 'gold-1e6': return {
      fraction: s.totalAllTime.div(1e6).toNumber(),
      label: formatNumber(s.totalAllTime) + ' / 1.00M',
    };
    case 'gold-1e9': return {
      fraction: s.totalAllTime.div(1e9).toNumber(),
      label: formatNumber(s.totalAllTime) + ' / 1.00B',
    };
    case 'gold-1e12': return {
      fraction: s.totalAllTime.div(1e12).toNumber(),
      label: formatNumber(s.totalAllTime) + ' / 1.00T',
    };
    case 'gold-1e15': return {
      fraction: s.totalAllTime.div(1e15).toNumber(),
      label: formatNumber(s.totalAllTime) + ' / 1.00Qa',
    };
    default: return { fraction: 0, label: '' };
  }
}

export function createSettings(options: SettingsOptions) {
  const overlay = el('div', '');
  overlay.id = 'settings';
  overlay.hidden = true;

  const card = el('div', 'settings-card');
  const head = el('div', 'settings-head');
  head.append(el('h2', 'settings-title', 'Настройки'));
  const close = el('button', 'settings-close');
  close.type = 'button';
  close.setAttribute('aria-label', 'Закрыть');
  close.innerHTML = CLOSE_SVG;
  head.append(close);

  const soundRow = el('button', 'settings-sound');
  soundRow.type = 'button';
  soundRow.setAttribute('role', 'switch');
  soundRow.append(el('span', 'settings-sound-label', 'Голос круга'));
  const soundState = el('span', 'settings-sound-state', 'звучит');
  const knob = el('span', 'switch');
  knob.append(el('span', 'switch-knob'));
  const soundRight = el('span', 'settings-sound-right');
  soundRight.append(soundState, knob);
  soundRow.append(soundRight);

  const tabs = el('div', 'settings-tabs');
  tabs.setAttribute('role', 'tablist');
  const tabDefs: { id: SettingsTab; label: string }[] = [
    { id: 'stats', label: 'Летопись' },
    { id: 'ach', label: 'Достижения' },
    { id: 'save', label: 'Сохранение' },
  ];
  const tabButtons = tabDefs.map((def) => {
    const button = el('button', 'settings-tab', def.label);
    button.type = 'button';
    button.dataset.tab = def.id;
    button.setAttribute('role', 'tab');
    tabs.append(button);
    return { id: def.id, button };
  });

  const body = el('div', 'settings-body');

  // --- Летопись ---
  const statsPanel = el('section', 'settings-panel');
  statsPanel.dataset.panel = 'stats';
  const statGrid = el('div', 'stat-grid');
  function statCard(label: string, wide = false): HTMLElement {
    const box = el('div', 'stat-card' + (wide ? ' wide' : ''));
    box.append(el('span', 'stat-label', label));
    const value = el('span', 'stat-value', '—');
    box.append(value);
    statGrid.append(box);
    return value;
  }
  const vTotal = statCard('Всего собрано', true);
  const vRun = statCard('За этот забег');
  const vRate = statCard('Доход в секунду');
  const vTaps = statCard('Тапов');
  const vCrits = statCard('Критов');
  const vRunes = statCard('Рун поймано');
  const vAsc = statCard('Вознесений');
  const vEssence = statCard('Эссенция');
  const vMult = statCard('Общий множитель');
  const vTime = statCard('Время у круга', true);
  statsPanel.append(statGrid);

  // --- Достижения ---
  const achPanel = el('section', 'settings-panel');
  achPanel.dataset.panel = 'ach';
  const achSummary = el('p', 'settings-text');
  const achList = el('div', 'ach-list');
  const achCells = ACHIEVEMENTS.map((a) => {
    const cell = el('div', 'ach-card');
    const icon = el('span', 'ach-icon');
    icon.innerHTML = LOCK_SVG;
    const main = el('div', 'ach-body');
    main.append(el('div', 'ach-name', a.name));
    main.append(el('div', 'ach-desc', a.desc));
    const bar = el('span', 'ach-bar');
    const fill = el('span', 'ach-bar-fill');
    bar.append(fill);
    main.append(bar);
    const state = el('span', 'ach-state', '—');
    cell.append(icon, main, state);
    achList.append(cell);
    return { id: a.id, cell, icon, fill, state };
  });
  achPanel.append(achSummary, achList);

  // --- Сохранение ---
  const savePanel = el('section', 'settings-panel');
  savePanel.dataset.panel = 'save';
  savePanel.append(
    el(
      'p',
      'settings-callout',
      'Прогресс живёт только в этом браузере. Очистка данных сайта сотрёт его. Скопируй код и сохрани в заметках — им можно вернуть круг на любом устройстве.'
    )
  );
  savePanel.append(el('div', 'settings-section', 'Код сохранения'));
  const codeBox = el('textarea', 'settings-code');
  codeBox.readOnly = true;
  const copyButton = el('button', 'settings-btn primary');
  copyButton.type = 'button';
  const copyIcon = el('span', 'btn-icon');
  copyIcon.innerHTML = COPY_SVG;
  copyButton.append(copyIcon, el('span', '', 'Скопировать код'));
  savePanel.append(codeBox, copyButton);
  savePanel.append(el('div', 'settings-section', 'Восстановление'));
  const inputBox = el('textarea', 'settings-code');
  inputBox.placeholder = 'CLK1:…';
  const importButton = el('button', 'settings-btn', 'Загрузить из кода');
  importButton.type = 'button';
  savePanel.append(inputBox, importButton);

  // --- Облако ---
  savePanel.append(el('div', 'settings-section', 'Облако'));
  savePanel.append(
    el(
      'p',
      'settings-text',
      'Сейв уходит на сервер раз в 15 минут и только при реальных изменениях. Ключ — это пароль от твоего облака: кто знает ключ, может забрать прогресс. Сохрани его в заметках.'
    )
  );
  const cloudState = el('p', 'settings-text', 'Облако выключено.');
  const cloudToggle = el('button', 'settings-btn primary', 'Включить облако');
  cloudToggle.type = 'button';
  const cloudCopy = el('button', 'settings-btn', 'Скопировать ключ облака');
  cloudCopy.type = 'button';
  const cloudKeyBox = el('textarea', 'settings-code');
  cloudKeyBox.placeholder = 'Ключ облака: 32 символа…';
  cloudKeyBox.style.height = '44px';
  const cloudRestore = el('button', 'settings-btn', 'Восстановить из облака');
  cloudRestore.type = 'button';
  const cloudDelete = el('button', 'settings-btn', 'Удалить облако');
cloudDelete.type = 'button';
savePanel.append(cloudState, cloudToggle, cloudCopy, cloudKeyBox, cloudRestore, cloudDelete);

// --- Резервные копии ---
savePanel.append(el('div', 'settings-section', 'Резервные копии'));
savePanel.append(
  el(
    'p',
    'settings-text',
    'Игра хранит три локальные копии сейва, обновляются раз в 10 минут. Если прогресс испортился — можно откатиться.'
  )
);
const backupRow = el('div', '');
backupRow.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;';
const backupButtons = [1, 2, 3].map((slot) => {
  const b = el('button', 'settings-btn', 'Копия ' + slot);
  b.type = 'button';
  b.style.cssText = 'width:auto;flex:1;min-width:90px;margin:0;';
  backupRow.appendChild(b);
  return { slot, button: b };
});
savePanel.append(backupRow);

  body.append(statsPanel, achPanel, savePanel);
  const status = el('p', 'settings-status');
  // Отпечаток сборки: в бою это хэш из имени файла сборки, в dev — «dev».
  // По нему видно, какая версия у друга, без вопросов «а ты обновлял?».
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
  const build = script?.src.match(/assets\/[^/]*-([\w-]+)\.js/)?.[1] ?? 'dev';
  const buildLine = el('p', 'settings-status', 'Пепельный Круг · сборка ' + build);
  buildLine.style.cssText = 'color:var(--bone-4);font-weight:500;min-height:0;margin-top:2px;';
  card.append(head, soundRow, tabs, body, status, buildLine);
  overlay.append(card);
  document.body.appendChild(overlay);

  const panels: { id: SettingsTab; node: HTMLElement }[] = [
    { id: 'stats', node: statsPanel },
    { id: 'ach', node: achPanel },
    { id: 'save', node: savePanel },
  ];
  let activeTab: SettingsTab = 'stats';

  function selectTab(tab: SettingsTab): void {
    activeTab = tab;
    for (const item of tabButtons) {
      const on = item.id === tab;
      item.button.classList.toggle('active', on);
      item.button.setAttribute('aria-selected', String(on));
    }
    for (const panel of panels) panel.node.hidden = panel.id !== tab;
    body.scrollTop = 0;
  }
  for (const item of tabButtons) {
    item.button.addEventListener('click', () => selectTab(item.id));
  }

  function setStatus(text: string): void {
    status.textContent = text;
  }

  function refreshSound(): void {
    const muted = options.getState().settings.muted === true;
    soundRow.setAttribute('aria-checked', String(!muted));
    soundRow.classList.toggle('on', !muted);
    soundState.textContent = muted ? 'тишина' : 'звучит';
  }

  function refreshStats(): void {
    const s = options.getState();
    const critRate = s.stats.taps > 0 ? Math.round((s.stats.crits / s.stats.taps) * 100) : 0;
    vTotal.textContent = formatNumber(s.totalAllTime);
    vRun.textContent = formatNumber(s.totalThisRun);
    vRate.textContent = formatRate(incomePerSec(s)) + '/с';
    vTaps.textContent = String(s.stats.taps);
    vCrits.textContent = s.stats.crits + ' · ' + critRate + '%';
    vRunes.textContent = String(s.stats.runes);
    vAsc.textContent = String(s.ascensions);
    vEssence.textContent = String(s.essence);
    vMult.textContent =
      '×' +
      (prestigeMultiplier(s.essence) * achievementMultiplier(s.achievements.length)).toFixed(2);
    vTime.textContent = formatDuration(s.stats.playMs);
  }

  function refreshAchievements(): void {
    const s = options.getState();
    for (const cell of achCells) {
      const open = s.achievements.includes(cell.id);
      cell.cell.classList.toggle('open', open);
      const prog = progressFor(cell.id, s);
      const width = Math.round(Math.min(1, Math.max(0, open ? 1 : prog.fraction)) * 100) + '%';
      if (cell.fill.style.width !== width) cell.fill.style.width = width;
      cell.state.textContent = open ? '✓' : prog.label;
      const want = open ? CHECK_SVG : LOCK_SVG;
      if (cell.icon.dataset.state !== String(open)) {
        cell.icon.dataset.state = String(open);
        cell.icon.innerHTML = want;
      }
    }
    achSummary.textContent =
      'Открыто ' + s.achievements.length + ' из ' + ACHIEVEMENTS.length +
      ' · бонус к доходу ×' + achievementMultiplier(s.achievements.length).toFixed(2);
  }

  function refreshCloud(): void {
  const key = cloudKey();
  const st = cloudStatus();
  if (key !== null) {
    let text = 'Облако включено · ключ ' + key.slice(0, 8) + '…';
    if (st.lastPushAt > 0) {
      const time = new Date(st.lastPushAt).toLocaleTimeString('ru-RU', {
        hour: '2-digit',
        minute: '2-digit',
      });
      if (st.lastPushOk) text += ' · отправлено в ' + time;
      else if (st.lastError === 'conflict')
        text += ' · Версии не совпадают — облачное сохранение не было перезаписано. Прогресс на этом устройстве сохранён. Чтобы загрузить версию из облака, восстанови облачное сохранение.';
      else if (st.lastError === 'network') text += ' · сеть недоступна, повторим позже';
      else if (st.lastError === 'server') text += ' · сервер не ответил, повторим позже';
      else text += ' · запись отклонена сервером (лимит или формат)';
    }
    cloudState.textContent = text;
    cloudToggle.textContent = 'Выключить облако';
    cloudToggle.classList.remove('primary');
    cloudCopy.style.display = 'flex';
    cloudDelete.style.display = 'flex';
  } else {
    cloudState.textContent = 'Облако выключено — прогресс только в этом браузере.';
    cloudToggle.textContent = 'Включить облако';
    cloudToggle.classList.add('primary');
    cloudCopy.style.display = 'none';
    cloudDelete.style.display = 'none';
  }
  for (const item of backupButtons) {
    const exists = restoreBackup(item.slot) !== null;
    item.button.disabled = !exists;
    item.button.style.opacity = exists ? '1' : '0.45';
  }
}

  function open(tab?: SettingsTab): void {
codeBox.value = exportCode(options.getState());
inputBox.value = '';
setStatus('');

// Индикатор ошибки сохранения
const existingWarning = savePanel.querySelector('.save-error-warning');
if (saveError && !existingWarning) {
const warning = el('p', 'settings-callout save-error-warning', '⚠️ Ошибка сохранения: память браузера переполнена или доступ заблокирован. Используй облачный сейв или экспорт кода.');
warning.style.color = 'var(--gold-bright)';
savePanel.prepend(warning);
} else if (!saveError && existingWarning) {
existingWarning.remove();
}

refreshSound();
refreshStats();
refreshAchievements();
refreshCloud();
selectTab(tab ?? activeTab);
overlay.hidden = false;
}

  function closeSettings(): void {
    overlay.hidden = true;
  }
  close.addEventListener('click', closeSettings);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeSettings();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !overlay.hidden) closeSettings();
  });

  soundRow.addEventListener('click', () => {
    options.onToggleSound();
    refreshSound();
  });

  copyButton.addEventListener('click', async () => {
    codeBox.value = exportCode(options.getState());
    try {
      await navigator.clipboard.writeText(codeBox.value);
      setStatus('Код скопирован. Сохрани его в надёжном месте.');
    } catch {
      codeBox.focus();
      codeBox.select();
      setStatus('Скопируй вручную: код выделен.');
    }
    Promise.resolve(navigator.storage?.persist?.()).catch(() => {});
  });

  importButton.addEventListener('click', () => {
    const imported = importCode(inputBox.value);
    if (!imported) {
      setStatus('Код не распознан. Проверь, что он скопирован целиком.');
      return;
    }
    options.confirm({
      title: 'Заменить прогресс?',
      rune: 'vault',
      text:
        'В коде: золото ' + formatNumber(imported.gold) + ', эссенция ' + imported.essence + '.\n' +
        'Текущий прогресс будет потерян.',
      okLabel: 'Загрузить',
      onOk: () => {
        options.onImport(imported);
        inputBox.value = '';
        codeBox.value = exportCode(options.getState());
        refreshSound();
        refreshStats();
        refreshAchievements();
        setStatus('Прогресс загружен.');
      },
    });
  });

  cloudToggle.addEventListener('click', async () => {
    if (cloudKey() !== null) {
      unlinkCloud();
      refreshCloud();
      setStatus('Облако выключено. Данные на сервере не удалены — ключ по-прежнему работает.');
      return;
    }
    const key = enableCloud();
    if (key === null) {
      setStatus('Не удалось сохранить ключ. Проверь, что браузер не блокирует данные сайта.');
      return;
    }
    cloudToggle.disabled = true;
    cloudToggle.style.opacity = '0.6';
    const ok = await pushSave(exportCode(options.getState()));
    cloudToggle.disabled = false;
    cloudToggle.style.opacity = '1';
    refreshCloud();
    setStatus(
      ok
        ? 'Облако включено. Скопируй ключ и сохрани его в заметках.'
        : 'Ключ создан, но сервер не ответил. Отправка повторится автоматически.'
    );
  });

  cloudCopy.addEventListener('click', async () => {
    const key = cloudKey();
    if (key === null) return;
    try {
      await navigator.clipboard.writeText(key);
      setStatus('Ключ облака скопирован. Это пароль от твоего прогресса.');
    } catch {
      cloudKeyBox.value = key;
      cloudKeyBox.focus();
      cloudKeyBox.select();
      setStatus('Скопируй ключ вручную: он выделен в поле ниже.');
    }
  });

  cloudRestore.addEventListener('click', async () => {
    const key = cloudKeyBox.value.trim().toLowerCase();
    if (!isValidKey(key)) {
      setStatus('Ключ — 32 символа из цифр и букв a–f. Проверь, что скопирован целиком.');
      return;
    }
    cloudRestore.disabled = true;
    cloudRestore.style.opacity = '0.6';
    const code = await pullSave(key);
    cloudRestore.disabled = false;
    cloudRestore.style.opacity = '1';
    if (code === null) {
      setStatus('Сервер не ответил или ключ не найден. Проверь ключ и сеть.');
      return;
    }
    const imported = importCode(code);
    if (!imported) {
      setStatus('Сейв в облаке повреждён.');
      return;
    }
    options.confirm({
      title: 'Заменить прогресс?',
      rune: 'vault',
      text:
        'В облаке: золото ' + formatNumber(imported.gold) + ', эссенция ' + imported.essence + '.\n' +
        'Текущий прогресс будет потерян.',
      okLabel: 'Загрузить',
      onOk: () => {
        linkCloud(key);
        options.onImport(imported);
        void pushSave(exportCode(options.getState()));
        cloudKeyBox.value = '';
        refreshCloud();
        refreshSound();
        refreshStats();
        refreshAchievements();
        setStatus('Прогресс загружен из облака, ключ привязан к этому устройству.');
      },
    });
  });

cloudDelete.addEventListener('click', () => {
  if (cloudKey() === null) return;
  options.confirm({
    title: 'Удалить облако?',
    rune: 'vault',
    text:
      'Запись на сервере будет стёрта, ключ перестанет работать.\n' +
      'Локальный прогресс останется. Скопируй код сохранения, если хочешь страховку.',
    okLabel: 'Удалить',
    onOk: async () => {
      cloudDelete.disabled = true;
      const ok = await deleteCloud();
      cloudDelete.disabled = false;
      refreshCloud();
      setStatus(ok ? 'Облачная запись удалена, ключ отвязан.' : 'Сервер не ответил. Попробуй ещё раз.');
    },
  });
});
for (const item of backupButtons) {
  item.button.addEventListener('click', () => {
    const backup = restoreBackup(item.slot);
    if (!backup) {
      setStatus('Копия ' + item.slot + ' пуста или повреждена.');
      refreshCloud();
      return;
    }
    options.confirm({
      title: 'Откатиться к копии ' + item.slot + '?',
      rune: 'vault',
      text:
        'В копии: золото ' + formatNumber(backup.gold) + ', эссенция ' + backup.essence + '.\n' +
        'Текущий прогресс будет заменён.',
      okLabel: 'Восстановить',
      onOk: () => {
        options.onImport(backup);
        refreshSound();
        refreshStats();
        refreshAchievements();
        refreshCloud();
        setStatus('Прогресс восстановлен из копии ' + item.slot + '.');
      },
    });
  });
}

  return { open };
}