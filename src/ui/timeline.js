// Línea de tiempo: reproducción, filas por propiedad de la capa elegida, keyframes arrastrables y easing por keyframe.
import { deleteKeyframe, getLayer, isLocked, latProp, moveKeyframe, pinProp, setKeyframeEasing, trackValue, editProp } from '../core/docModel.js';
import { easingNames } from '../core/anim.js';
import { fxPropOptions } from '../core/nodeFx.js';
import { button, checkInput, el, numberInput } from './dom.js';

const LABEL_W = 150;
const RULER_H = 24;
const ROW_H = 22;
const easingLabels = { linear: 'Lineal', ease: 'Suave', easeIn: 'Entrada lenta', easeOut: 'Salida lenta', easeInOut: 'Entrada y salida', overshoot: 'Rebote (pasa de largo)', anticipate: 'Anticipación', hold: 'Escalón (mantiene)' };

export function timelineRows(layer) {
  if (!layer) return [];
  const rows = [
    { label: 'Posición X', props: ['tx'] }, { label: 'Posición Y', props: ['ty'] }, { label: 'Rotación', props: ['rot'] },
    { label: 'Escala X', props: ['sx'] }, { label: 'Escala Y', props: ['sy'] }, { label: 'Opacidad', props: ['op'] },
  ];
  (layer.pins ?? []).forEach((pin, i) => rows.push({ label: `Pin ${i + 1}`, props: [pinProp(pin.id, 'x'), pinProp(pin.id, 'y')] }));
  if (layer.lattice) {
    const nodes = new Set(Object.keys(layer.tracks).filter((key) => key.startsWith('lat.')).map((key) => Number(key.split('.')[1])));
    [...nodes].sort((a, b) => a - b).forEach((i) => rows.push({ label: `Jaula nodo ${i}`, props: [latProp(i, 'x'), latProp(i, 'y')] }));
  }
  // Parámetros de efectos de un nodo: solo los que tienen animación (los demás se editan en el inspector).
  fxPropOptions(layer).filter(([prop]) => layer.tracks[prop]?.length).forEach(([prop, label]) => rows.push({ label, props: [prop] }));
  return rows;
}

// Tiempos con keyframe de una fila (unión de sus propiedades), con el easing del primero que lo tenga.
export function rowKeys(layer, row) {
  const map = new Map();
  row.props.forEach((prop) => (layer.tracks[prop] ?? []).forEach((key) => { const k = Math.round(key.t * 1000) / 1000; if (!map.has(k)) map.set(k, key.e); }));
  return [...map.entries()].sort((a, b) => a[0] - b[0]).map(([t, e]) => ({ t, e }));
}

export class Timeline {
  constructor(root, store, { onTogglePlay }) {
    this.root = root;
    this.store = store;
    this.onTogglePlay = onTogglePlay;
    this.drag = null;
    this.buildBar();
    this.area = el('div', { class: 'tl-canvas' });
    this.canvas = el('canvas');
    this.area.append(this.canvas);
    this.root.append(this.bar, this.area);
    this.ctx = this.canvas.getContext('2d');
    this.canvas.addEventListener('pointerdown', (e) => this.down(e));
    this.canvas.addEventListener('pointermove', (e) => this.move(e));
    this.canvas.addEventListener('pointerup', (e) => this.up(e));
    this.canvas.addEventListener('pointercancel', (e) => this.up(e));
    this.canvas.addEventListener('dblclick', (e) => this.doubleClick(e));
    new ResizeObserver(() => this.draw()).observe(this.area);
    store.on((topic) => {
      if (topic === 'doc' || topic === 'selection' || topic === 'time' || topic === 'playing') { this.syncBar(); this.draw(); }
    });
    window.addEventListener('keydown', (e) => {
      if (document.querySelector('.modal-overlay') || this.root.inert || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && this.store.selectedKeys.length) { e.preventDefault(); this.copySelected(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && this.store.keyClipboard) { e.preventDefault(); this.pasteKeys(); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.store.selectedKeys.length && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) { e.preventDefault(); this.deleteSelected(); }
    });
    this.syncBar();
    this.draw();
  }

  get doc() { return this.store.doc; }
  get rows() { return timelineRows(this.store.layer); }
  get locked() { const layer = this.store.layer; return Boolean(layer && isLocked(this.doc, layer.id)); }
  xOf(t, w) { return LABEL_W + 12 + (t / Math.max(1, this.doc.duration)) * (w - LABEL_W - 28); }
  frameAt(x, w) { return ((x - LABEL_W - 12) / (w - LABEL_W - 28)) * Math.max(1, this.doc.duration); }

  buildBar() {
    const { store } = this;
    this.playBtn = button('▶', () => this.onTogglePlay(), { title: 'Reproducir / pausar (Espacio)' });
    this.timeLabel = el('span', { class: 'time' });
    this.easeSelect = el('select', { title: 'Easing del keyframe elegido: cómo sale de ese keyframe hacia el siguiente', onChange: (e) => this.setEasing(e.target.value) });
    easingNames.forEach((name) => this.easeSelect.append(el('option', { value: name, text: easingLabels[name] ?? name })));
    this.fpsInput = numberInput(store.doc.fps, (v) => store.commit({ ...store.doc, fps: Math.max(1, Math.min(60, Math.round(v))) }), { digits: 0 });
    this.durInput = numberInput(store.doc.duration, (v) => store.commit({ ...store.doc, duration: Math.max(2, Math.min(600, Math.round(v))) }), { digits: 0 });
    this.loopWrap = checkInput(store.doc.loop, (v) => store.commit({ ...store.doc, loop: v }), 'Bucle');
    this.keyWrap = checkInput(store.autoKey, (v) => { store.autoKey = v; }, 'Auto-key');
    this.bar = el('div', { class: 'tl-bar' },
      button('⏮', () => store.setTime(0), { title: 'Al inicio (Inicio)' }), button('◀', () => store.setTime(Math.round(store.time) - 1), { title: 'Cuadro anterior (←)' }), this.playBtn,
      button('▶|', () => store.setTime(Math.round(store.time) + 1), { title: 'Cuadro siguiente (→)' }), this.timeLabel,
      el('span', { class: 'muted', text: 'fps' }), this.fpsInput, el('span', { class: 'muted', text: 'cuadros' }), this.durInput, this.loopWrap, this.keyWrap,
      el('span', { class: 'muted', text: 'Easing' }), this.easeSelect,
      button('Borrar key', () => this.deleteSelected(), { title: 'Borra el keyframe elegido (Supr)' }),
      el('span', { class: 'muted', text: 'Doble clic en una fila = keyframe nuevo' }));
  }

  syncBar() {
    const { store } = this;
    this.playBtn.textContent = store.playing ? '⏸' : '▶';
    const t = Math.round(store.time);
    this.timeLabel.textContent = `${t} / ${store.doc.duration}  ·  ${(t / store.doc.fps).toFixed(2)} s`;
    if (document.activeElement !== this.fpsInput) this.fpsInput.value = String(store.doc.fps);
    if (document.activeElement !== this.durInput) this.durInput.value = String(store.doc.duration);
    this.loopWrap.querySelector('input').checked = store.doc.loop;
    this.keyWrap.querySelector('input').checked = store.autoKey;
    const selected = this.selectedKeyInfo();
    this.easeSelect.disabled = !selected;
    if (selected) this.easeSelect.value = typeof selected.e === 'string' ? selected.e : 'easeInOut';
  }

  selectedKeyInfo() {
    const sels = this.store.selectedKeys;
    if (!sels.length) return null;
    const sel = sels[0];
    const layer = this.store.layer;
    if (!layer) return null;
    const row = this.rows[sel.rowIndex];
    return row ? rowKeys(layer, row).find((key) => Math.abs(key.t - sel.t) < 1e-3) ?? null : null;
  }

  setEasing(easing) {
    const sels = this.store.selectedKeys;
    const layer = this.store.layer;
    if (!sels.length || !layer) return;
    if (this.locked) { this.store.emit('locked'); return; }
    let next = this.doc;
    for (const sel of sels) {
      const row = this.rows[sel.rowIndex];
      if (row) row.props.forEach((prop) => { next = setKeyframeEasing(next, layer.id, prop, sel.t, easing); });
    }
    this.store.commit(next);
  }

  deleteSelected() {
    const sels = this.store.selectedKeys;
    const layer = this.store.layer;
    if (!sels.length || !layer) return;
    if (this.locked) { this.store.emit('locked'); return; }
    let next = this.doc;
    for (const sel of sels) {
      const row = this.rows[sel.rowIndex];
      if (row) row.props.forEach((prop) => { next = deleteKeyframe(next, layer.id, prop, sel.t); });
    }
    this.store.selectedKeys = [];
    this.store.commit(next);
  }

  copySelected() {
    const layer = this.store.layer;
    if (!layer || !this.store.selectedKeys.length) return;
    this.store.keyClipboard = this.store.selectedKeys.map((sel) => {
      const row = this.rows[sel.rowIndex];
      const keys = {};
      if (row) row.props.forEach((prop) => {
        const k = (layer.tracks[prop] ?? []).find((kk) => Math.abs(kk.t - sel.t) < 1e-3);
        if (k) keys[prop] = { v: k.v, e: k.e };
      });
      return { rowIndex: sel.rowIndex, t: sel.t, keys };
    });
  }

  pasteKeys() {
    const clip = this.store.keyClipboard;
    const layer = this.store.layer;
    if (!clip || !layer || this.locked) return;
    const t0 = Math.min(...clip.map((c) => c.t));
    const dt = Math.round(this.store.time - t0);
    let next = this.doc;
    const newSel = [];
    for (const item of clip) {
      const row = this.rows[item.rowIndex];
      if (!row) continue;
      const nt = Math.max(0, Math.min(this.doc.duration, Math.round(item.t + dt)));
      row.props.forEach((prop) => {
        const k = item.keys[prop];
        if (k) {
          next = editProp(next, layer.id, prop, nt, k.v, { autoKey: true });
          next = setKeyframeEasing(next, layer.id, prop, nt, k.e);
        }
      });
      newSel.push({ rowIndex: item.rowIndex, t: nt });
    }
    this.store.selectedKeys = newSel;
    this.store.commit(next);
  }

  draw() {
    const { ctx, canvas } = this;
    const w = Math.max(200, this.area.clientWidth);
    const rows = this.rows;
    const h = Math.max(this.area.clientHeight, RULER_H + rows.length * ROW_H + 4);
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#1b1e25'; ctx.fillRect(0, 0, w, h);
    const doc = this.doc;
    // regla
    ctx.fillStyle = '#232731'; ctx.fillRect(0, 0, w, RULER_H);
    ctx.font = '10px system-ui'; ctx.fillStyle = '#8b93a5'; ctx.textBaseline = 'middle';
    const everyLabel = Math.max(1, Math.round(doc.fps / 4));
    for (let f = 0; f <= doc.duration; f += 1) {
      const x = this.xOf(f, w);
      const big = f % everyLabel === 0;
      ctx.strokeStyle = big ? '#4a5266' : '#2e3340';
      ctx.beginPath(); ctx.moveTo(x, big ? RULER_H - 10 : RULER_H - 5); ctx.lineTo(x, RULER_H); ctx.stroke();
      if (big && w / doc.duration * everyLabel > 22) ctx.fillText(String(f), x + 2, 8);
    }
    const layer = this.store.layer;
    if (!layer) {
      ctx.fillStyle = '#8b93a5'; ctx.textBaseline = 'alphabetic';
      ctx.fillText('Elegí una capa para ver y editar sus keyframes.', LABEL_W + 20, RULER_H + 30);
    }
    rows.forEach((row, i) => {
      const y = RULER_H + i * ROW_H;
      ctx.fillStyle = i % 2 ? '#1b1e25' : '#1f232b'; ctx.fillRect(0, y, w, ROW_H);
      ctx.fillStyle = '#c4cad8'; ctx.textBaseline = 'middle'; ctx.fillText(row.label, 10, y + ROW_H / 2);
      const keys = rowKeys(layer, row);
      if (keys.length > 1) {
        ctx.strokeStyle = 'rgba(163,138,63,.5)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(this.xOf(keys[0].t, w), y + ROW_H / 2); ctx.lineTo(this.xOf(keys[keys.length - 1].t, w), y + ROW_H / 2); ctx.stroke(); ctx.lineWidth = 1;
      }
      keys.forEach((key) => {
        const selected = this.store.selectedKeys.some((s) => s.rowIndex === i && Math.abs(s.t - key.t) < 1e-3);
        this.diamond(this.xOf(key.t, w), y + ROW_H / 2, selected ? '#ff7ab5' : key.e === 'hold' ? '#7fd1ae' : '#ffd166');
      });
    });
    // fin del bucle y cabezal
    ctx.strokeStyle = 'rgba(255,255,255,.2)'; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(this.xOf(doc.duration, w), RULER_H); ctx.lineTo(this.xOf(doc.duration, w), h); ctx.stroke(); ctx.setLineDash([]);
    const px = this.xOf(this.store.time, w);
    ctx.strokeStyle = '#ff5d73'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke(); ctx.lineWidth = 1;
    ctx.fillStyle = '#ff5d73'; ctx.beginPath(); ctx.moveTo(px - 6, 0); ctx.lineTo(px + 6, 0); ctx.lineTo(px, 9); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#14161b'; ctx.fillRect(0, 0, LABEL_W, RULER_H);
    ctx.fillStyle = '#8b93a5'; ctx.textBaseline = 'middle'; ctx.fillText(layer ? layer.name.slice(0, 22) : '', 10, RULER_H / 2);
  }

  diamond(x, y, color) {
    const { ctx } = this;
    ctx.fillStyle = color; ctx.strokeStyle = '#14161b';
    ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 6, y); ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  local(event) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top, w: rect.width };
  }

  down(event) {
    const { x, y, w } = this.local(event);
    this.canvas.setPointerCapture(event.pointerId);
    const layer = this.store.layer;
    if (this.store.playing) { this.store.playing = false; this.store.emit('playing'); }
    if (y >= RULER_H && layer) {
      const rowIndex = Math.floor((y - RULER_H) / ROW_H);
      const row = this.rows[rowIndex];
      if (row) {
        const hit = rowKeys(layer, row).find((key) => Math.abs(this.xOf(key.t, w) - x) < 7);
        if (hit) {
          const already = this.store.selectedKeys.some((s) => s.rowIndex === rowIndex && Math.abs(s.t - hit.t) < 1e-3);
          if (event.ctrlKey || event.metaKey) {
            if (already) this.store.selectedKeys = this.store.selectedKeys.filter((s) => !(s.rowIndex === rowIndex && Math.abs(s.t - hit.t) < 1e-3));
            else this.store.selectedKeys = [...this.store.selectedKeys, { rowIndex, t: hit.t }];
          } else if (event.shiftKey && this.store.selectedKeys.length) {
            const last = this.store.selectedKeys[this.store.selectedKeys.length - 1];
            if (last.rowIndex === rowIndex) {
              const t0 = Math.min(last.t, hit.t), t1 = Math.max(last.t, hit.t);
              const extra = rowKeys(layer, row).filter((k) => k.t >= t0 - 1e-3 && k.t <= t1 + 1e-3).map((k) => ({ rowIndex, t: k.t }));
              const combined = [...this.store.selectedKeys, ...extra];
              const seen = new Set();
              this.store.selectedKeys = combined.filter((s) => { const k = s.rowIndex + ':' + s.t; if (seen.has(k)) return false; seen.add(k); return true; });
            } else this.store.selectedKeys = [{ rowIndex, t: hit.t }];
          } else {
            this.store.selectedKeys = [{ rowIndex, t: hit.t }];
          }
          this.store.setTime(hit.t);
          if (this.locked) { this.store.emit('locked'); this.drag = { kind: 'scrub' }; this.draw(); return; }
          this.drag = { kind: 'key', rowIndex, t: hit.t, base: this.doc, began: false, layerId: layer.id };
          this.store.emit('selection-key');
          this.syncBar(); this.draw();
          return;
        }
      }
      if (!event.ctrlKey && !event.metaKey) this.store.selectedKeys = [];
    }
    this.drag = { kind: 'scrub' };
    this.store.setTime(Math.round(this.frameAt(x, w)));
  }

  move(event) {
    if (!this.drag) return;
    const { x, w } = this.local(event);
    const frame = Math.max(0, Math.min(this.doc.duration, Math.round(this.frameAt(x, w))));
    if (this.drag.kind === 'scrub') { this.store.setTime(frame); return; }
    const drag = this.drag;
    if (frame === Math.round(drag.t)) return;
    const row = this.rows[drag.rowIndex];
    const layer = getLayer(drag.base, drag.layerId);
    if (!row || !layer) return;
    if (rowKeys(layer, row).some((key) => Math.abs(key.t - frame) < 1e-3)) return; // no pisar otro keyframe
    if (!drag.began) { this.store.begin(); drag.began = true; }
    let next = drag.base;
    row.props.forEach((prop) => { next = moveKeyframe(next, layer.id, prop, drag.t, frame); });
    this.store.selectedKeys = [{ rowIndex: drag.rowIndex, t: frame }];
    this.store.preview(next);
    this.store.setTime(frame);
    drag.base = next;
    drag.t = frame;
  }

  up(event) {
    try { this.canvas.releasePointerCapture(event.pointerId); } catch { /* ya liberado */ }
    this.drag = null;
  }

  doubleClick(event) {
    const { x, y, w } = this.local(event);
    const layer = this.store.layer;
    if (!layer || y < RULER_H) return;
    if (this.locked) { this.store.emit('locked'); return; }
    const rowIndex = Math.floor((y - RULER_H) / ROW_H);
    const row = this.rows[rowIndex];
    if (!row) return;
    const frame = Math.max(0, Math.min(this.doc.duration, Math.round(this.frameAt(x, w))));
    let next = this.doc;
    row.props.forEach((prop) => { next = editProp(next, layer.id, prop, frame, trackValue(this.doc, layer, prop, frame), { autoKey: true }); });
    this.store.selectedKeys = [{ rowIndex, t: frame }];
    this.store.commit(next);
    this.store.setTime(frame);
  }
}
