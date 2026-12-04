import type { GameState } from '../game/state';
import { exportCode, importCode } from '../save/save';
import { formatNumber } from '../game/format';

interface SettingsOptions {
  getState: () => GameState;
  onToggleSound: () => void;
  onImport: (state: GameState) => void;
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

// Окно настроек поверх игры: звук и резервная копия сохранения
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
    head, soundButton, backupTitle, backupText, codeBox, copyButton,
    restoreText, inputBox, importButton, status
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
    overlay.hidden = false;
  }

  function closeSettings(): void {
    overlay.hidden = true;
  }

  close.addEventListener('click', closeSettings);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeSettings(); // тап по затемнению закрывает окно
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
    // Просим браузер хранить данные постоянно, чтобы их не вычищали при нехватке места
    Promise.resolve(navigator.storage?.persist?.()).catch(() => {});
  });

  importButton.addEventListener('click', () => {
    const imported = importCode(inputBox.value);
    if (!imported) {
      setStatus('Код не распознан. Проверь, что он скопирован целиком.');
      return;
    }
    const ok = window.confirm(
      'Заменить текущий прогресс сохранением из кода?\n\n' +
        'В коде: золото ' + formatNumber(imported.gold) + ', эссенция ' + imported.essence + '.\n' +
        'Текущий прогресс будет потерян.'
    );
    if (!ok) return;
    options.onImport(imported);
    inputBox.value = '';
    codeBox.value = exportCode(options.getState());
    refreshSound();
    setStatus('Прогресс загружен.');
  });

  return { open: openSettings };
}