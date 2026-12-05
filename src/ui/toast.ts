// Тосты достижений сверху экрана: не перехватывают тапы, сами гаснут
export function createToasts() {
  const root = document.createElement('div');
  root.id = 'toasts';
  
  // Доступность: скринридер озвучит появление нового тоста
  root.setAttribute('aria-live', 'polite');
  root.setAttribute('role', 'status');
  
  document.body.appendChild(root);

  function show(title: string, desc: string): void {
    const node = document.createElement('div');
    node.className = 'toast';
    node.append(document.createTextNode('Достижение: ' + title));
    const small = document.createElement('small');
    small.textContent = desc;
    node.append(small);
    root.appendChild(node);
    
    setTimeout(() => {
      node.classList.add('out');
      setTimeout(() => node.remove(), 450);
    }, 3200);
    
    // Держим не больше 3 тостов одновременно, чтобы не засорять экран
    while (root.children.length > 3) {
      root.firstElementChild?.remove();
    }
  }

  return { show };
}