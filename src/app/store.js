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
    this.savedDoc = doc;
    this.listeners = new Set();
  }

  on(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  emit(topic) { this.listeners.forEach((listener) => listener(topic)); }

  // Edición con deshacer. `begin()` guarda el estado una sola vez al empezar un arrastre; `preview` lo reemplaza sin historial.
  commit(doc) { if (doc === this.doc) return; this.history.push(this.doc); this.doc = doc; this.dirty = doc !== this.savedDoc; this.fixSelection(); this.fixTime(); this.emit('doc'); }
  begin() { this.history.push(this.doc); }
  preview(doc) { this.doc = doc; this.dirty = doc !== this.savedDoc; this.emit('doc'); }
  replace(doc) { this.doc = doc; this.history = new History(); this.selection = null; this.time = 0; this.selectedKeys = []; this.savedDoc = doc; this.dirty = false; this.playing = false; this.wandRegion = null; this.emit('playing'); this.emit('doc'); this.emit('selection'); this.emit('time'); }

  undo() { const previous = this.history.undo(this.doc); if (previous) { this.doc = previous; this.dirty = previous !== this.savedDoc; this.selectedKeys = []; this.wandRegion = null; this.fixSelection(); this.fixTime(); this.emit('doc'); } }
  redo() { const next = this.history.redo(this.doc); if (next) { this.doc = next; this.dirty = next !== this.savedDoc; this.selectedKeys = []; this.wandRegion = null; this.fixSelection(); this.fixTime(); this.emit('doc'); } }
  fixSelection() { if (this.selection && !this.doc.layers.some((layer) => layer.id === this.selection)) this.select(null); }

  fixTime() { if (this.time > this.doc.duration) this.setTime(this.doc.duration); }

  markSaved() { this.savedDoc = this.doc; this.dirty = false; this.emit('saved'); }

  select(id) { if (this.selection === id) return; this.selection = id; this.selectedKeys = []; this.wandRegion = null; this.emit('selection'); }
  setTime(t) { if (!Number.isFinite(t)) return; this.time = Math.max(0, Math.min(this.doc.duration, t)); this.emit('time'); }
  setTool(tool) { this.tool = tool; this.emit('tool'); }
  setOption(name, value) { this.options = { ...this.options, [name]: value }; this.emit('options'); }
  get layer() { return this.doc.layers.find((layer) => layer.id === this.selection) ?? null; }
}
