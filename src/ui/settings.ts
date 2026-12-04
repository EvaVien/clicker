import type { GameState } from '../game/state';
import { exportCode, importCode } from '../save/save';
import { formatNumber, formatDuration } from '../game/format';
import { prestigeMultiplier } from '../game/prestige';
import { ACHIEVEMENTS, achievementMultiplier } from '../game/achievements';
import type { ConfirmRequest } from './confirm';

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

// Окно настроек поверх игры: звук, летопись, достижения и резервная копия
export function createSettings(options: SettingsOptions) {
  const overlay = el('div', '');
  overlay.id = 'settings';
  overlay.hidden = true;

  const card = el('div', 'settings-card');
  const head = el('div', 'settings-head');
  const title = el('h2', 'settings-title', 'Настройки');
  const close = el('button', 'settings-close', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Закрыть');
  head.append(title, close);

  const soundButton = el('button', 'settings-btn');
  soundButton.type = 'button';

  const statsTitle = el('div', 'settings-section', 'Летопись круга');
  const statsBox = el('div', 'settings-stats');
  function statRow(label: string): HTMLElement {
    const row = el('div', 'settings-stat');
    row.append(el('span', 'settings-stat-label', label));
    const value = el('span', 'settings-stat-value', '—');
    row.append(value);
    statsBox.append(row);
    return value;
  }
  const statTotal = statRow('Всего собрано');
  const statRun = statRow('За этот забег');
  const statTaps = statRow('Тапов');
  const statCrits = statRow('Критов');
  const statRunes = statRow('Рун поймано');
  const statAscensions = statRow('Вознесений');
  const statEssence = statRow('Эссенция');
  const statTime = statRow('Время в игре');

  function refreshStats(): void {
    const s = options.getState();
    statTotal.textContent = formatNumber(s.totalAllTime);
    statRun.textContent = formatNumber(s.totalThisRun);
    statTaps.textContent = String(s.stats.taps);
    statCrits.textContent = String(s.stats.crits);
    statRunes.textContent = String(s.stats.runes);
    statAscensions.textContent = String(s.ascensions);
    statEssence.textContent = s.essence + ' (×' + prestigeMultiplier(s.essence).toFixed(1) + ')';
    statTime.textContent = formatDuration(s.stats.playMs);
  }

  const achTitle = el('div', 'settings-section', 'Достижения');
  const achBox = el('div', 'settings-ach');
  const achCells = ACHIEVEMENTS.map((a) => {
    const cell = el('div', 'settings-ach-cell');
    cell.append(el('span', 'settings-ach-name', a.name));
    cell.title = a.desc;
    achBox.append(cell);
    return { id: a.id, cell };
  });
  const achLine = el('p', 'settings-text', '');

  function refreshAchievements(): void {
    const s = options.getState();
    for (const c of achCells) c.cell.classList.toggle('open', s.achievements.includes(c.id));
    achLine.textContent =
      'Открыто ' + s.achievements.length + ' из ' + ACHIEVEMENTS.length +
      ' · бонус к доходу ×' + achievementMultiplier(s.achievements.length).toFixed(2);
  }

  const backupTitle = el('div', 'settings-section', 'Резервная копия');
  const backupText = el(
    'p',
    'settings-text',
    'Прогресс хранится только в этом браузере. Если очистить данные сайта, он пропадёт. ' +
      'Скопируй код и сохрани его, например, в заметках.'
  );
  const codeBox = el('textarea', 'settings-code');
  codeBox.readOnly = true;
  const copyButton = el('button', 'settings-btn primary', 'Скопировать код');
  copyButton.type = 'button';

  const restoreText = el('p', 'settings-text', 'Чтобы восстановить прогресс, вставь код сюда.');
  const inputBox = el('textarea', 'settings-code');
  inputBox.placeholder = 'CLK1:…';
  const importButton = el('button', 'settings-btn', 'Загрузить');
  importButton.type = 'button';

  const status = el('p', 'settings-status');

  card.append(
    head, soundButton, statsTitle, statsBox, achTitle, achBox, achLine,
    backupTitle, backupText, codeBox, copyButton, restoreText, inputBox, importButton, status
  );
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  function setStatus(text: string): void {
    status.textContent = text;
  }

  function refreshSound(): void {
    soundButton.textContent =
      options.getState().settings.muted === true ? 'Голос круга: тишина' : 'Голос круга: звучит';
  }

  function openSettings(): void {
    codeBox.value = exportCode(options.getState());
    inputBox.value = '';
    setStatus('');
    refreshSound();
    refreshStats();
    refreshAchievements();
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

  soundButton.addEventListener('click', () => {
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
      setStatus('Автоматически скопировать не вышло: код выделен, скопируй его вручную.');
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

  return { open: openSettings };
}