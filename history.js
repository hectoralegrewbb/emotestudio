// Historial de deshacer/rehacer: guarda referencias a documentos inmutables, no copias.
export class History {
  constructor(limit = 200) {
    this.limit = limit;
    this.past = [];
    this.future = [];
  }

  push(doc) {
    this.past.push(doc);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }

  undo(current) {
    if (!this.canUndo) return null;
    this.future.push(current);
    return this.past.pop();
  }

  redo(current) {
    if (!this.canRedo) return null;
    this.past.push(current);
    return this.future.pop();
  }
}
