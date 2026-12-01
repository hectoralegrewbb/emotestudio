// Barra de ámbito: «Principal › Nodo» con botón para salir. Solo se ve mientras se edita el interior de un nodo.
import { getNode } from '../core/nodes.js';
import { button, el } from './dom.js';

export class ScopeBar {
  constructor(root, store, { contextLabel }) {
    this.root = root;
    this.store = store;
    this.contextLabel = contextLabel;
    store.on((topic) => { if (topic === 'scope' || topic === 'doc') this.render(); });
    this.render();
  }

  render() {
    const { store, root } = this;
    root.hidden = !store.scope;
    this.contextLabel.hidden = !store.scope;
    if (!store.scope) { root.replaceChildren(); return; }
    const trail = [...store.scopeTrail, store.scope].map((id) => getNode(store.rootDoc, id)?.name ?? '?');
    const crumbs = ['Principal', ...trail].flatMap((name, i, all) => [i ? el('span', { class: 'crumb', text: '›' }) : null, el('span', { class: `crumb${i === all.length - 1 ? ' now' : ''}`, text: name })]);
    root.replaceChildren(button('◂ Salir del nodo', () => store.exitNode(), { title: 'Volver al nivel anterior (las ediciones ya están guardadas en el nodo)', cls: 'small' }), ...crumbs.filter(Boolean));
  }
}
