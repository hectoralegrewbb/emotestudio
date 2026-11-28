// Ayudas mínimas para armar DOM sin framework.
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(props ?? {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === false) return;
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (key === 'value') node.value = value;
    else node.setAttribute(key, value === true ? '' : value);
  });
  children.flat().forEach((child) => { if (child !== null && child !== undefined && child !== false) node.append(child.nodeType ? child : document.createTextNode(String(child))); });
  return node;
}

export const button = (label, onClick, { title, active, cls = '' } = {}) => el('button', { type: 'button', class: `btn ${cls}${active ? ' active' : ''}`, title, onClick }, label);

export function numberInput(value, onCommit, { step = 1, min, max, digits = 2 } = {}) {
  const shown = Number.isFinite(value) ? Math.round(value * 10 ** digits) / 10 ** digits : 0;
  const input = el('input', { type: 'number', step, min, max, value: String(shown) });
  input.addEventListener('change', () => { const v = Number(input.value); if (!input.value.trim() || !Number.isFinite(v)) { input.value = String(shown); return; } onCommit(Math.max(min ?? -Infinity, Math.min(max ?? Infinity, v))); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
  return input;
}

export function selectInput(options, value, onChange) {
  const select = el('select');
  options.forEach(([val, label]) => select.append(el('option', { value: val, text: label })));
  select.value = value ?? '';
  select.addEventListener('change', () => onChange(select.value));
  return select;
}

export function checkInput(value, onChange, label) {
  const input = el('input', { type: 'checkbox' });
  input.checked = Boolean(value);
  input.addEventListener('change', () => onChange(input.checked));
  return el('label', { class: 'check' }, input, label);
}

export const field = (label, control, key = null) => el('div', { class: `field${key ? '' : ' nokey'}` }, el('label', { text: label }), control, key);

export function toast(message, isError = false) {
  const node = document.getElementById('toast');
  node.textContent = message;
  node.className = `toast${isError ? ' err' : ''}`;
  node.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { node.hidden = true; }, isError ? 6000 : 2600);
}

export function download(bytes, name, mime) {
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// Agrupa muchas notificaciones en un solo trabajo por cuadro de animación.
export function rafScheduler(fn) {
  let pending = false;
  return () => { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; fn(); }); };
}
