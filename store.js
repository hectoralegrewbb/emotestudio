// Estado de la aplicación: documento (inmutable, con deshacer), selección, tiempo, herramienta y opciones de vista.
import { History } from '../core/history.js';

export class Store {
  constructor(doc) {
    this.doc = doc;
    this.history = new History();
    this.selection = null;
    this.time = 0;
    this.playing = false;
    this.tool = 'move';
    this.autoKey = true;
    this.options = { wire: true, frame: true, onion: false, wandTolerance: 25 }; // onion off por defecto (caro en mobile)
    this.selectedKeys = []; // [{ rowIndex, t }, ...]
    this.wandRegion = null;
    this.keyClipboard = null;
    this.dirty = false;
    this.listeners = new Set();
  }

  on(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  emit(topic) { this.listeners.forEach((listener) => listener(topic)); }

  // Edición con deshacer. `begin()` guarda el estado una sola vez al empezar un arrastre; `preview` lo reemplaza sin historial.
  commit(doc) { this.history.push(this.doc); this.doc = doc; this.dirty = true; this.emit('doc'); }
  begin() { this.history.push(this.doc); }
  preview(doc) { this.doc = doc; this.dirty = true; this.emit('doc'); }
  replace(doc) { this.doc = doc; this.history = new History(); this.selection = null; this.time = 0; this.selectedKeys = []; this.dirty = false; this.emit('doc'); this.emit('selection'); this.emit('time'); }

  undo() { const previous = this.history.undo(this.doc); if (previous) { this.doc = previous; this.fixSelection(); this.emit('doc'); } }
  redo() { const next = this.history.redo(this.doc); if (next) { this.doc = next; this.fixSelection(); this.emit('doc'); } }
  fixSelection() { if (this.selection && !this.doc.layers.some((layer) => layer.id === this.selection)) this.select(null); }

  select(id) { if (this.selection === id) return; this.selection = id; this.selectedKeys = []; this.emit('selection'); }
  setTime(t) { this.time = Math.max(0, Math.min(this.doc.duration, t)); this.emit('time'); }
  setTool(tool) { this.tool = tool; this.emit('tool'); }
  setOption(name, value) { this.options = { ...this.options, [name]: value }; this.emit('options'); }
  get layer() { return this.doc.layers.find((layer) => layer.id === this.selection) ?? null; }
}
