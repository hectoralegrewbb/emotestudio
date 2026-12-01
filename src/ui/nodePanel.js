// Biblioteca de nodos (panel izquierdo): crear nodos desde capas o vacíos, entrar a editarlos, instanciarlos en el
// cuadro actual, duplicarlos, renombrarlos y borrarlos. Un mismo nodo puede estar en varios lugares: editarlo cambia todas sus instancias.
import { canInstantiate, createEmptyNode, deleteNode, duplicateNode, getNode, nodeFromLayers, nodeList, nodeUsage, updateNode, addNodeInstance } from '../core/nodes.js';
import { button, el, rafScheduler } from './dom.js';
import { toast } from './dom.js';

export class NodePanel {
  constructor(root, store) {
    this.root = root;
    this.store = store;
    const schedule = rafScheduler(() => this.render());
    store.on((topic) => { if (topic === 'doc' || topic === 'selection' || topic === 'scope') schedule(); });
    this.render();
  }

  // Ejecuta una operación sobre el documento actual (puede lanzar un mensaje claro para el usuario).
  run(action) {
    try { action(); } catch (error) { toast(error.message, true); }
  }

  fromSelection() {
    const { store } = this;
    const layer = store.layer;
    if (!layer) { toast('Elegí una capa (o una capa ✛ con sus hijas) para convertirla en nodo.', true); return; }
    this.run(() => {
      const { doc, layer: instance, warnings } = nodeFromLayers(store.doc, [layer.id], { name: layer.name });
      store.commit(doc);
      store.select(instance.id);
      toast(warnings.length ? warnings[0] : `Nodo «${instance.name}» creado. Doble clic en él para editarlo por dentro.`, warnings.length > 0);
    });
  }

  emptyNode() {
    const { store } = this;
    this.run(() => {
      const [doc, instance, def] = createEmptyNode(store.doc, { containerId: store.scope, time: Math.round(store.time) });
      store.commit(doc);
      store.select(instance.id);
      store.enterNode(def.id);
    });
  }

  instantiate(def) {
    const { store } = this;
    this.run(() => {
      const [doc, instance] = addNodeInstance(store.doc, def.id, { containerId: store.scope, time: Math.round(store.time) });
      store.commit(doc);
      store.select(instance.id);
    });
  }

  rename(def) {
    const name = window.prompt('Nombre del nodo', def.name);
    if (name) this.store.commit(this.wrap(updateNode(this.store.rootDoc, def.id, { name })));
  }

  // Las operaciones sobre definiciones trabajan sobre el documento real: se vuelve a la forma que espera el store.
  wrap(rootNext) { return this.store.scope ? { ...this.store.doc, nodes: rootNext.nodes } : rootNext; }

  duplicate(def) { this.run(() => { const [doc] = duplicateNode(this.store.rootDoc, def.id); this.store.commit(this.wrap(doc)); }); }

  remove(def) {
    const used = nodeUsage(this.store.rootDoc, def.id);
    if (used) { toast(`«${def.name}» se usa en ${used} ${used === 1 ? 'lugar' : 'lugares'}: eliminá primero sus instancias.`, true); return; }
    if (!window.confirm(`¿Eliminar el nodo «${def.name}»?`)) return;
    this.run(() => this.store.commit(this.wrap(deleteNode(this.store.rootDoc, def.id))));
  }

  render() {
    const { store } = this;
    const root = store.rootDoc;
    const defs = nodeList(root);
    const rows = defs.map((def) => {
      const allowed = canInstantiate(root, store.scope, def.id) && def.id !== store.scope;
      return el('div', { class: 'node-row', title: `${def.duration} cuadros a ${def.fps} fps` },
        el('span', { class: 'icon', text: '◈' }), el('span', { class: 'name', text: def.name }), el('span', { class: 'meta', text: `${def.duration}f · ×${nodeUsage(root, def.id)}` }),
        el('span', { class: 'mini', title: 'Entrar a editar el nodo', text: '⏎', onClick: () => store.enterNode(def.id) }),
        el('span', { class: `mini${allowed ? '' : ' off'}`, title: allowed ? 'Agregar una instancia en el cuadro actual' : 'No se puede: crearía un ciclo o superaría 8 niveles', text: '＋', onClick: () => allowed && this.instantiate(def) }),
        el('span', { class: 'mini', title: 'Duplicar la definición', text: '⎘', onClick: () => this.duplicate(def) }),
        el('span', { class: 'mini', title: 'Renombrar', text: '✎', onClick: () => this.rename(def) }),
        el('span', { class: 'mini', title: 'Eliminar (solo si no se usa)', text: '✕', onClick: () => this.remove(def) }));
    });
    this.root.replaceChildren(
      el('h3', { text: `Nodos (${defs.length})` }),
      el('div', { class: 'row' }, button('Capa → nodo', () => this.fromSelection(), { cls: 'small', title: 'Convierte la capa elegida (y sus hijas del rig) en un nodo reutilizable' }), button('+ Nodo vacío', () => this.emptyNode(), { cls: 'small', title: 'Crea un nodo vacío y entra a editarlo' })),
      ...(rows.length ? rows : [el('p', { class: 'hint', text: 'Un nodo es una animación propia (ojos que parpadean, una chispa, un gesto) con su duración, efectos y filtros. Se arma aparte y se coloca donde haga falta, las veces que haga falta.' })]));
    void getNode;
  }
}
