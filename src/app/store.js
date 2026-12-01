// Estado de la aplicación: documento (inmutable, con deshacer), selección, tiempo, herramienta y opciones de vista.
// `rootDoc` es el documento real (historial, guardado y recuperación). `doc` es lo que edita la interfaz: el mismo
// documento o, si se «entró» a un nodo, la vista de ese nodo (ver core/nodeScope.js); las ediciones vuelven al real.
import { History } from '../core/history.js';
import { applyScopedDoc, scopedView, scopeExists } from '../core/nodeScope.js';

export class Store {
  constructor(doc) {
    this.rootDoc = doc;
    this.scope = null; // id del nodo que se está editando (null = documento principal)
    this.scopeTrail = []; // ámbitos anteriores, para volver paso a paso
    this.scopeCache = null;
    this.history = new History();
    this.selection = null;
    this.time = 0;
    this.playing = false;
    this.tool = 'move';
    this.autoKey = true;
    this.options = { wire: true, frame: true, onion: false, context: true, wandTolerance: 25 }; // onion off por defecto (caro en mobile)
    this.selectedKeys = []; // [{ rowIndex, t }, ...]
    this.wandRegion = null;
    this.keyClipboard = null;
    this.dirty = false;
    this.savedDoc = doc;
    this.listeners = new Set();
  }

  get doc() {
    if (!this.scope) return this.rootDoc;
    const cache = this.scopeCache;
    if (!cache || cache.root !== this.rootDoc || cache.scope !== this.scope) this.scopeCache = { root: this.rootDoc, scope: this.scope, view: scopedView(this.rootDoc, this.scope) };
    return this.scopeCache.view;
  }

  on(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  emit(topic) { this.listeners.forEach((listener) => listener(topic)); }

  toRoot(doc) { return this.scope ? applyScopedDoc(this.rootDoc, this.scope, doc) : doc; }
  setRoot(next) { this.rootDoc = next; this.dirty = next !== this.savedDoc; }

  // Edición con deshacer. `begin()` guarda el estado una sola vez al empezar un arrastre; `preview` lo reemplaza sin historial.
  commit(doc) {
    if (doc === this.doc) return;
    const next = this.toRoot(doc);
    if (next === this.rootDoc) return;
    this.history.push(this.rootDoc);
    this.setRoot(next);
    this.fixSelection(); this.fixTime(); this.emit('doc');
  }
  begin() { this.history.push(this.rootDoc); }
  preview(doc) { this.setRoot(this.toRoot(doc)); this.emit('doc'); }
  replace(doc) {
    this.rootDoc = doc; this.scope = null; this.scopeTrail = []; this.history = new History(); this.selection = null; this.time = 0; this.selectedKeys = [];
    this.savedDoc = doc; this.dirty = false; this.playing = false; this.wandRegion = null;
    this.emit('playing'); this.emit('doc'); this.emit('selection'); this.emit('time'); this.emit('scope');
  }

  undo() { const previous = this.history.undo(this.rootDoc); if (previous) this.restore(previous); }
  redo() { const next = this.history.redo(this.rootDoc); if (next) this.restore(next); }
  restore(doc) {
    this.setRoot(doc); this.selectedKeys = []; this.wandRegion = null;
    this.fixScope(); this.fixSelection(); this.fixTime(); this.emit('doc');
  }
  fixSelection() { if (this.selection && !this.doc.layers.some((layer) => layer.id === this.selection)) this.select(null); }

  fixTime() { if (this.time > this.doc.duration) this.setTime(this.doc.duration); }

  // Si deshacer elimina el nodo que se editaba, se vuelve al documento principal.
  fixScope() {
    if (this.scope && !scopeExists(this.rootDoc, this.scope)) this.leaveAll();
    this.scopeTrail = this.scopeTrail.filter((id) => scopeExists(this.rootDoc, id));
  }

  markSaved() { this.savedDoc = this.rootDoc; this.dirty = false; this.emit('saved'); }

  // ---------- ámbito de nodo ----------
  enterNode(nodeId) {
    if (!scopeExists(this.rootDoc, nodeId) || nodeId === this.scope) return false;
    if (this.scope) this.scopeTrail.push(this.scope);
    this.changeScope(nodeId);
    return true;
  }
  exitNode() {
    if (!this.scope) return false;
    this.changeScope(this.scopeTrail.pop() ?? null);
    return true;
  }
  leaveAll() { this.scopeTrail = []; this.changeScope(null); }
  changeScope(nodeId) {
    this.scope = nodeId;
    this.playing = false; this.selection = null; this.selectedKeys = []; this.wandRegion = null; this.time = 0;
    this.emit('playing'); this.emit('scope'); this.emit('doc'); this.emit('selection'); this.emit('time');
  }

  select(id) { if (this.selection === id) return; this.selection = id; this.selectedKeys = []; this.wandRegion = null; this.emit('selection'); }
  setTime(t) { if (!Number.isFinite(t)) return; this.time = Math.max(0, Math.min(this.doc.duration, t)); this.emit('time'); }
  setTool(tool) { this.tool = tool; this.emit('tool'); }
  setOption(name, value) { this.options = { ...this.options, [name]: value }; this.emit('options'); }
  get layer() { return this.doc.layers.find((layer) => layer.id === this.selection) ?? null; }
}
