import { runeSvg } from './icons';

export interface ConfirmRequest {
  title: string;
  text: string; // строки через \n
  okLabel: string;
  cancelLabel?: string;
  hideCancel?: boolean; // окно с одной кнопкой: например, «С возвращением»
  rune?: string;
  onOk: () => void;
}

// Окно подтверждения в стиле игры: вознесение и загрузка кода больше не системные окна
export function createConfirm() {
  const overlay = document.createElement('div');
  overlay.id = 'confirm';
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');

  const card = document.createElement('div');
  card.className = 'confirm-card';

  const rune = document.createElement('div');
  rune.className = 'confirm-rune';

  const title = document.createElement('h2');
  title.className = 'confirm-title';

  const body = document.createElement('div');
  body.className = 'confirm-text';
  body.setAttribute('aria-live', 'polite');

  const actions = document.createElement('div');
  actions.className = 'confirm-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'confirm-btn';

  const okBtn = document.createElement('button');
  okBtn.type = 'button';
  okBtn.className = 'confirm-btn primary';

  actions.append(cancelBtn, okBtn);
  card.append(rune, title, body, actions);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  let pending: ConfirmRequest | null = null;

  function close(): void {
    overlay.hidden = true;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    pending = null;
  }

  cancelBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close(); // тап по затемнению закрывает
  });
  document.addEventListener('keydown', (e) => {
    if (overlay.hidden) return;
    if (e.key === 'Escape') close();
    if (e.key === 'Enter') {
      e.preventDefault();
      okBtn.click();
    }
  });
  okBtn.addEventListener('click', () => {
    const request = pending;
    close();
    request?.onOk();
  });

  function ask(request: ConfirmRequest): void {
    pending = request;
    rune.innerHTML = runeSvg(request.rune ?? 'prestige');
    title.textContent = request.title;
    body.textContent = '';
    for (const line of request.text.split('\n')) {
      if (line.trim() === '') continue;
      const p = document.createElement('p');
      p.textContent = line;
      body.appendChild(p);
    }
    okBtn.textContent = request.okLabel;
    cancelBtn.textContent = request.cancelLabel ?? 'Отмена';
    cancelBtn.hidden = request.hideCancel === true;
    overlay.hidden = false;
    okBtn.focus();
  }

  return { ask };
}