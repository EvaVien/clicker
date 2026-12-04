// Тосты достижений сверху экрана: не перехватывают тапы, сами гаснут
export function createToasts() {
  const root = document.createElement('div');
  root.id = 'toasts';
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
    while (root.children.length > 3) root.firstElementChild?.remove();
  }

  return { show };
}