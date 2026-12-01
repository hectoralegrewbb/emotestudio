// Visor: dibuja el cuadro con WebGL y encima (canvas 2D) los controles de edición: caja, pivote, malla, pines y jaula.
// Maneja zoom/paneo y las herramientas de arrastre (mover, rotar, escalar, pivote, pines, jaula). Toda edición pasa por el store.
import { GlRenderer } from '../render/glRenderer.js';
import { evaluateFrame, propValue, worldState } from '../core/pose.js';
import { createPoseClient } from '../app/poseClient.js';
import { documentToLocal, localToDocument, pickLayer, pivotInDocument, worldToLocalDelta } from '../core/pick.js';
import { addPin, editProp, getLayer, isLocked, latProp, pinProp, removePin, trackValue, updateLayer } from '../core/docModel.js';
import { latticeNodeCount, latticeNodePosition } from '../core/deform.js';
import { pickTriangle } from '../core/mesh.js';
import { invert, apply } from '../core/skeleton.js';
import { floodFill, extractRegion } from '../core/segment.js';
import { flattenItems, ghostItems, itemsBounds } from '../core/frameItems.js';
import { getNode } from '../core/nodes.js';

const HIT_MOUSE = 10;
const HIT_TOUCH = 28;
const isTouchDevice = () => (navigator.maxTouchPoints || 0) > 0 || window.matchMedia('(pointer: coarse)').matches;
function hitRadius(event) { return event?.pointerType === 'touch' ? HIT_TOUCH : HIT_MOUSE; }

export const tools = [
  { id: 'wand', label: 'Varita', key: 'w', hint: 'Clic sobre una capa: selecciona la región de color similar (tolerancia en el inspector). Después podés extraerla a una capa nueva.' },
  { id: 'move', label: 'Mover', key: 'v', hint: 'Arrastrá una capa para moverla. Con Auto-key se crea un keyframe en el cuadro actual (podés mover el pivote-cruz de una capa vacía).' },
  { id: 'rotate', label: 'Rotar', key: 'r', hint: 'Arrastrá en cualquier lado: rota la capa elegida alrededor de su pivote (Shift = saltos de 15°).' },
  { id: 'scale', label: 'Escalar', key: 's', hint: 'Arrastrá alejándote o acercándote al pivote para agrandar o achicar la capa elegida.' },
  { id: 'pivot', label: 'Pivote', key: 'p', hint: 'Arrastrá el pivote (la cruz) al punto sobre el que la capa debe girar y escalar: cuello, base de la oreja…' },
  { id: 'pin', label: 'Pines', key: 'n', hint: 'Clic sobre la malla = pin nuevo (ancla). Arrastrá un pin para deformar en este cuadro. Alt+clic o clic derecho lo borra. Los pines sin mover quedan fijos.' },
  { id: 'lattice', label: 'Jaula', key: 'l', hint: 'Activá la jaula en el panel derecho y arrastrá sus nodos: deforma suave toda la capa (ojos, mejillas, flequillo).' },
];

export class Viewport {
  constructor(store, { host, glCanvas, overlay, onChange }) {
    this.store = store;
    this.host = host;
    this.glCanvas = glCanvas;
    this.overlay = overlay;
    this.ctx = overlay.getContext('2d');
    this.renderer = new GlRenderer(glCanvas);
    this.view = { x: 0, y: 0, scale: 1 };
    this.size = { w: 1, h: 1 };
    this.items = [];
    this.drag = null;
    this.spaceDown = false;
    this.fitted = false;
    this.onChange = onChange;
    this.poseClient = createPoseClient();
    this.reqId = 0;
    this.pointers = new Map(); // pointerId → {x, y}
    this.pinch = null;
    new ResizeObserver(() => this.resize()).observe(host);
    overlay.addEventListener('pointerdown', (e) => this.down(e));
    overlay.addEventListener('pointermove', (e) => this.move(e));
    overlay.addEventListener('pointerup', (e) => this.up(e));
    overlay.addEventListener('pointercancel', (e) => this.up(e));
    overlay.addEventListener('dblclick', (e) => this.doubleClick(e));
    overlay.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    overlay.addEventListener('contextmenu', (e) => e.preventDefault());
    this.resize();
  }

  get doc() { return this.store.doc; }
  get dpr() { const d = window.devicePixelRatio || 1; return isTouchDevice() ? Math.min(d, 1.5) : Math.min(d, 2); }
  toDoc(px, py) { return [this.view.x + px / this.view.scale, this.view.y + py / this.view.scale]; }
  toScreen(x, y) { return [(x - this.view.x) * this.view.scale, (y - this.view.y) * this.view.scale]; }
  get time() { return this.store.time; }
  get editTime() { return Math.round(this.store.time); }

  resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.size = { w, h };
    this.overlay.width = Math.round(w * this.dpr);
    this.overlay.height = Math.round(h * this.dpr);
    if (this.doc.width) this.fit();
    this.render();
  }

  fit() {
    const { w, h } = this.size;
    const scale = Math.max(0.05, Math.min((w - 60) / this.doc.width, (h - 60) / this.doc.height));
    this.view = { scale, x: this.doc.width / 2 - w / 2 / scale, y: this.doc.height / 2 - h / 2 / scale };
    this.fitted = true;
    this.render();
  }

  wheel(event) {
    event.preventDefault();
    const rect = this.overlay.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    const [wx, wy] = this.toDoc(px, py);
    const scale = Math.max(0.05, Math.min(40, this.view.scale * (event.deltaY < 0 ? 1.15 : 1 / 1.15)));
    this.view = { scale, x: wx - px / scale, y: wy - py / scale };
    this.render();
  }

  render() {
    if (this._raf) return; // throttle: un frame por rAF
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      this._doRender();
    });
  }

  _doRender() {
    if (this.posePending) { this.poseRefresh = true; return; }
    this.posePending = true;
    const { w, h } = this.size;
    const dpr = this.dpr;
    const doc = this.doc;
    const t = this.time;
    const req = ++this.reqId;
    const draw = (items) => {
      // Durante playback el reloj sigue avanzando mientras el worker calcula.
      // Un cuadro terminado del mismo documento sigue siendo válido; rechazarlo
      // por su tiempo causaba inanición visual en dispositivos lentos.
      // Pausado/scrubbing sí exige el tiempo actual para no volver a un cuadro viejo.
      if (req !== this.reqId || doc !== this.doc || (!this.store.playing && t !== this.time)) return;
      this.items = items;
      this.renderedTime = t;
      const view = { x: this.view.x, y: this.view.y, scale: this.view.scale * dpr };
      const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
      // Pasadas previas: contexto del documento principal (al editar un nodo) y onion skin (solo escritorio).
      const passes = [];
      const context = this.contextItems(t);
      if (context) passes.push(context);
      if (this.store.options.onion && !isTouchDevice()) {
        passes.push(ghostItems(evaluateFrame(doc, Math.max(0, t - 1)), 0.22), ghostItems(evaluateFrame(doc, Math.min(doc.duration, t + 1)), 0.15));
      }
      passes.push(items);
      passes.forEach((list, index) => this.renderer.draw(doc, list, pw, ph, view, index === 0));
      this.drawOverlay();
      this.onChange?.();
    };
    this.poseClient.evaluate(doc, t).then(draw, () => {
      // Solo un error del worker activa el fallback, no uno del renderizador.
      draw(evaluateFrame(doc, t));
    }).catch((error) => {
      if (this.store.playing) { this.store.playing = false; this.store.emit('playing'); }
      this.onChange?.('hint', `No se pudo dibujar la animación: ${error.message}. Probá Ajustar o recargá el proyecto.`);
    }).finally(() => {
      this.posePending = false;
      if (this.poseRefresh) { this.poseRefresh = false; this.render(); }
    });
  }

  // ---------- overlay ----------
  drawOverlay() {
    const { ctx } = this;
    const { w, h } = this.size;
    const dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const doc = this.doc;
    if (this.store.options.frame) {
      const [x0, y0] = this.toScreen(0, 0);
      const [x1, y1] = this.toScreen(doc.width, doc.height);
      // doble trazo (oscuro + claro) para que el marco se distinga sobre cualquier color de fondo
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.setLineDash([7, 5]); ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); ctx.setLineDash([]);
    }
    const layer = this.store.layer;
    if (!layer) return;
    const t = this.renderedTime ?? this.time;
    const leaves = flattenItems(this.items).filter((entry) => entry.layerId === layer.id);
    if (leaves.length) {
      if (this.store.options.wire && layer.kind === 'image') this.drawWire(leaves[0]);
      this.drawBounds(itemsBounds(this.items, layer.id));
    }
    const [px, py] = this.toScreen(...pivotInDocument(doc, layer, t));
    [['rgba(0,0,0,.7)', 4], ['#ffd166', 1.8]].forEach(([color, width]) => {
      ctx.strokeStyle = color; ctx.lineWidth = width;
      ctx.beginPath(); ctx.arc(px, py, 5, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px - 10, py); ctx.lineTo(px + 10, py); ctx.moveTo(px, py - 10); ctx.lineTo(px, py + 10); ctx.stroke();
    });
    if (layer.kind === 'image') {
      if (this.store.tool === 'pin' || layer.pins?.length) this.drawPins(layer);
      if (layer.lattice && (this.store.tool === 'lattice')) this.drawLattice(layer);
    }
    // selección de varita
    const wr = this.store.wandRegion;
    if (wr && wr.layerId === this.store.selection && wr.mask) {
      const lyr = getLayer(this.doc, wr.layerId);
      if (lyr) {
        ctx.save();
        ctx.strokeStyle = '#6aa8ff';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        const [bx, by] = this.toScreen(lyr.x + wr.bounds.x, lyr.y + wr.bounds.y);
        const [ex, ey] = this.toScreen(lyr.x + wr.bounds.x + wr.bounds.w, lyr.y + wr.bounds.y + wr.bounds.h);
        ctx.strokeRect(bx, by, ex - bx, ey - by);
        ctx.restore();
      }
    }
  }

  drawWire(item) {
    const { ctx } = this;
    const p = item.positions;
    const idx = item.indices;
    ctx.beginPath();
    for (let k = 0; k < idx.length; k += 3) {
      const a = this.toScreen(p[idx[k] * 2], p[idx[k] * 2 + 1]);
      const b = this.toScreen(p[idx[k + 1] * 2], p[idx[k + 1] * 2 + 1]);
      const c = this.toScreen(p[idx[k + 2] * 2], p[idx[k + 2] * 2 + 1]);
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.closePath();
    }
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2.5; ctx.stroke(); // sombra: visible sobre fondos claros
    ctx.strokeStyle = 'rgba(120,185,255,.9)'; ctx.lineWidth = 1; ctx.stroke();
  }

  drawBounds(bounds) {
    if (!bounds) return;
    const { ctx } = this;
    const [sx0, sy0] = this.toScreen(bounds.x0, bounds.y0);
    const [sx1, sy1] = this.toScreen(bounds.x1, bounds.y1);
    ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 3; ctx.strokeRect(sx0, sy0, sx1 - sx0, sy1 - sy0);
    ctx.strokeStyle = '#ff7ab5'; ctx.lineWidth = 1.5; ctx.strokeRect(sx0, sy0, sx1 - sx0, sy1 - sy0);
  }

  pinDocPosition(layer, pin, t = this.time) {
    return localToDocument(this.doc, layer, t, propValue(this.doc, layer, pinProp(pin.id, 'x'), t), propValue(this.doc, layer, pinProp(pin.id, 'y'), t));
  }

  drawPins(layer) {
    const { ctx } = this;
    layer.pins.forEach((pin, i) => {
      const [x, y] = this.toScreen(...this.pinDocPosition(layer, pin, this.renderedTime ?? this.time));
      const animated = Boolean(layer.tracks[pinProp(pin.id, 'x')] || layer.tracks[pinProp(pin.id, 'y')]);
      ctx.fillStyle = animated ? '#ff7ab5' : '#6aa8ff';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '10px system-ui';
      ctx.fillText(String(i + 1), x + 9, y - 7);
    });
  }

  latticeNodeDoc(layer, i, t = this.time) {
    const [bx, by] = latticeNodePosition(layer.lattice, i);
    return localToDocument(this.doc, layer, t, bx + propValue(this.doc, layer, latProp(i, 'x'), t), by + propValue(this.doc, layer, latProp(i, 'y'), t));
  }

  drawLattice(layer) {
    const { ctx } = this;
    const { cols, rows } = layer.lattice;
    const nodes = Array.from({ length: latticeNodeCount(layer.lattice) }, (_, i) => this.toScreen(...this.latticeNodeDoc(layer, i, this.renderedTime ?? this.time)));
    ctx.strokeStyle = 'rgba(255,209,102,.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let j = 0; j <= rows; j += 1) for (let i = 0; i <= cols; i += 1) {
      const n = nodes[j * (cols + 1) + i];
      if (i < cols) { const m = nodes[j * (cols + 1) + i + 1]; ctx.moveTo(n[0], n[1]); ctx.lineTo(m[0], m[1]); }
      if (j < rows) { const m = nodes[(j + 1) * (cols + 1) + i]; ctx.moveTo(n[0], n[1]); ctx.lineTo(m[0], m[1]); }
    }
    ctx.stroke();
    nodes.forEach(([x, y], i) => {
      const keyed = Boolean(layer.tracks[latProp(i, 'x')] || layer.tracks[latProp(i, 'y')]);
      ctx.fillStyle = keyed ? '#ff7ab5' : '#ffd166';
      ctx.fillRect(x - 4, y - 4, 8, 8);
    });
  }

  // Al editar un nodo: el documento principal, atenuado y sin las instancias de este mismo nodo, como referencia de posición.
  contextItems(t) {
    const { store } = this;
    if (!store.scope || !store.options.context) return null;
    const root = store.rootDoc;
    if (!getNode(root, store.scope)) return null;
    const own = new Set(root.layers.filter((layer) => layer.kind === 'node' && layer.nodeId === store.scope).map((layer) => layer.id));
    const rootItems = evaluateFrame(root, Math.min(t, root.duration)).filter((item) => !own.has(item.layerId));
    return rootItems.length ? ghostItems(rootItems, 0.3) : null;
  }

  // ---------- interacción ----------

  updateCursor() {
    const tool = this.store.tool;
    this.overlay.style.cursor = this.spaceDown ? 'grab' : tool === 'pin' || tool === 'lattice' || tool === 'pivot' || tool === 'wand' ? 'crosshair' : tool === 'rotate' ? 'alias' : 'default';
  }

  pointer(event) {
    const rect = this.overlay.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const py = event.clientY - rect.top;
    return { px, py, doc: this.toDoc(px, py) };
  }

  down(event) {
    this.overlay.focus();
    this.overlay.setPointerCapture(event.pointerId);
    if (this.store.playing) { this.store.playing = false; this.store.emit('playing'); }
    const { px, py, doc: p } = this.pointer(event);
    this.pointers.set(event.pointerId, { x: px, y: py });
    if (this.pointers.size === 2) {
      // pinch start
      const pts = [...this.pointers.values()];
      const dx = pts[0].x - pts[1].x, dy = pts[0].y - pts[1].y;
      this.pinch = { dist: Math.hypot(dx, dy), midX: (pts[0].x + pts[1].x) / 2, midY: (pts[0].y + pts[1].y) / 2, view: { ...this.view }, scale0: this.view.scale };
      this.drag = null;
      return;
    }
    if (this.pointers.size > 2) return;
    if (event.button === 1 || this.spaceDown || (event.button === 2 && this.store.tool !== 'pin')) {
      this.drag = { kind: 'pan', px, py, view: { ...this.view } };
      return;
    }
    const store = this.store;
    const tool = store.tool;
    const layer = store.layer;
    const t = this.editTime;
    const base = store.doc;
    const start = { px, py, p, base, t, moved: false, began: false };
    // capa bloqueada: ninguna herramienta la edita (elegirla en el panel sigue permitido para poder desbloquearla)
    if (layer && tool !== 'move' && isLocked(base, layer.id)) { this.onChange?.('hint', `«${layer.name}» está bloqueada 🔒: desbloqueala en el panel de capas para editarla.`); return; }

    if (tool === 'wand' && layer?.kind === 'image') {
      const asset = base.assets[layer.assetId];
      if (!asset?.data) return;
      const [lx, ly] = documentToLocal(base, layer, t, ...p);
      const sx = Math.round(lx), sy = Math.round(ly);
      if (sx < 0 || sy < 0 || sx >= asset.width || sy >= asset.height) { this.onChange?.('hint', 'Clic sobre la imagen de la capa.'); return; }
      const tol = this.store.options.wandTolerance ?? 25;
      const reg = floodFill(asset.data, asset.width, asset.height, sx, sy, tol);
      if (!reg) { this.onChange?.('hint', 'No hay región en ese punto (probá más tolerancia).'); return; }
      this.store.wandRegion = { layerId: layer.id, ...reg };
      this.store.emit('wand');
      this.onChange?.('hint', `Región: ${reg.count} px. Usá «Extraer» en el inspector.`);
      this.drawOverlay(); // feedback inmediato
      this.render();
      return;
    }
    if (tool === 'pin' && layer?.kind === 'image') {
      const hit = layer.pins.findIndex((pin) => Math.hypot(...this.toScreen(...this.pinDocPosition(layer, pin)).map((v, k) => v - [px, py][k])) < hitRadius(event));
      if (hit >= 0) {
        if (event.altKey || event.button === 2) { store.commit(removePin(base, layer.id, layer.pins[hit].id)); return; }
        this.drag = { ...start, kind: 'pin', pinId: layer.pins[hit].id, layerId: layer.id };
        return;
      }
      if (event.button === 2) return;
      const [lx, ly] = documentToLocal(base, layer, t, ...p);
      if (pickTriangle(layer.mesh, lx, ly) < 0) { this.onChange?.('hint', 'El pin tiene que ir sobre la malla (se ve en celeste).'); return; }
      const [withPin, pin] = addPin(base, layer.id, lx, ly);
      store.commit(withPin);
      this.drag = { ...start, base: withPin, kind: 'pin', pinId: pin.id, layerId: layer.id, fresh: true };
      return;
    }
    if (tool === 'lattice' && layer?.lattice) {
      const count = latticeNodeCount(layer.lattice);
      for (let i = 0; i < count; i += 1) {
        const [sx, sy] = this.toScreen(...this.latticeNodeDoc(layer, i));
        if (Math.hypot(sx - px, sy - py) < hitRadius(event)) { this.drag = { ...start, kind: 'node', node: i, layerId: layer.id }; return; }
      }
      return;
    }
    if (tool === 'pivot' && layer) { this.drag = { ...start, kind: 'pivot', layerId: layer.id }; return; }
    if (tool === 'rotate' && layer) {
      const pivot = pivotInDocument(base, layer, t);
      this.drag = { ...start, kind: 'rotate', layerId: layer.id, pivot, a0: Math.atan2(p[1] - pivot[1], p[0] - pivot[0]), r0: trackValue(base, layer, 'rot', t) };
      return;
    }
    if (tool === 'scale' && layer) {
      const pivot = pivotInDocument(base, layer, t);
      this.drag = { ...start, kind: 'scale', layerId: layer.id, pivot, d0: Math.max(4, Math.hypot(p[0] - pivot[0], p[1] - pivot[1])), sx0: trackValue(base, layer, 'sx', t), sy0: trackValue(base, layer, 'sy', t) };
      return;
    }
    if (tool === 'move') {
      // agarrar la cruz del pivote de la capa elegida (capas vacías no tienen píxeles que clicar)
      if (layer && !isLocked(base, layer.id)) {
        const [sx, sy] = this.toScreen(...pivotInDocument(base, layer, t));
        if (Math.hypot(sx - px, sy - py) < hitRadius(event) + 4) { this.drag = { ...start, kind: 'move', layerId: layer.id, tx0: trackValue(base, layer, 'tx', t), ty0: trackValue(base, layer, 'ty', t) }; return; }
      }
      // las capas bloqueadas son «transparentes» al clic: se elige la que está detrás
      const hit = pickLayer(base, flattenItems(this.items).filter((item) => !isLocked(base, item.layerId)), p[0], p[1]);
      if (hit) {
        store.select(hit);
        const picked = getLayer(base, hit);
        this.drag = { ...start, kind: 'move', layerId: hit, tx0: trackValue(base, picked, 'tx', t), ty0: trackValue(base, picked, 'ty', t) };
      } else store.select(null);
    }
  }

  // Doble clic sobre un nodo: entra a editarlo.
  doubleClick(event) {
    if (this.drag) return;
    const { doc: p } = this.pointer(event);
    const base = this.store.doc;
    const hit = getLayer(base, pickLayer(base, flattenItems(this.items).filter((item) => !isLocked(base, item.layerId)), p[0], p[1]));
    if (hit?.kind === 'node') this.store.enterNode(hit.nodeId);
  }

  move(event) {
    const { px, py, doc: p } = this.pointer(event);
    if (this.pointers.has(event.pointerId)) this.pointers.set(event.pointerId, { x: px, y: py });
    if (this.pinch && this.pointers.size >= 2) {
      const pts = [...this.pointers.values()];
      const dx = pts[0].x - pts[1].x, dy = pts[0].y - pts[1].y;
      const dist = Math.hypot(dx, dy);
      const midX = (pts[0].x + pts[1].x) / 2, midY = (pts[0].y + pts[1].y) / 2;
      const scale = Math.max(0.05, Math.min(40, this.pinch.scale0 * (dist / Math.max(1, this.pinch.dist))));
      const [wx, wy] = this.toDoc(this.pinch.midX, this.pinch.midY);
      this.view = { scale, x: wx - midX / scale, y: wy - midY / scale };
      // also pan by mid delta
      const panDx = (midX - this.pinch.midX) / scale;
      const panDy = (midY - this.pinch.midY) / scale;
      this.view.x -= panDx; this.view.y -= panDy;
      this.render();
      return;
    }
    const drag = this.drag;
    if (!drag) return;
    if (drag.kind === 'pan') {
      this.view = { ...this.view, x: drag.view.x - (px - drag.px) / this.view.scale, y: drag.view.y - (py - drag.py) / this.view.scale };
      this.render();
      return;
    }
    if (!drag.moved && Math.hypot(px - drag.px, py - drag.py) < 3) return;
    drag.moved = true;
    const { store } = this;
    if (!drag.began && !drag.fresh) { store.begin(); drag.began = true; } // un solo paso de historial por arrastre
    const { base, t } = drag;
    const layer = getLayer(base, drag.layerId);
    if (!layer) return;
    const opts = { autoKey: store.autoKey };
    let next = base;
    if (drag.kind === 'move') {
      const [dx, dy] = worldToLocalDelta(base, layer.id, t, p[0] - drag.p[0], p[1] - drag.p[1]);
      next = editProp(editProp(base, layer.id, 'tx', t, drag.tx0 + dx, opts), layer.id, 'ty', t, drag.ty0 + dy, opts);
    } else if (drag.kind === 'rotate') {
      let delta = ((Math.atan2(p[1] - drag.pivot[1], p[0] - drag.pivot[0]) - drag.a0) * 180) / Math.PI;
      delta = ((delta + 540) % 360) - 180;
      let rot = drag.r0 + delta;
      if (event.shiftKey) rot = Math.round(rot / 15) * 15;
      next = editProp(base, layer.id, 'rot', t, rot, opts);
    } else if (drag.kind === 'scale') {
      const ratio = Math.max(0.02, Math.hypot(p[0] - drag.pivot[0], p[1] - drag.pivot[1]) / drag.d0);
      next = editProp(editProp(base, layer.id, 'sx', t, drag.sx0 * ratio, opts), layer.id, 'sy', t, drag.sy0 * ratio, opts);
    } else if (drag.kind === 'pivot') {
      const [rx, ry] = apply(invert(worldState(base, layer.id, t).matrix), p[0], p[1]);
      next = updateLayer(base, layer.id, { pivot: [rx, ry] });
    } else if (drag.kind === 'pin') {
      const [lx, ly] = documentToLocal(base, layer, t, p[0], p[1]);
      const pinRest = layer.pins.find((pin) => pin.id === drag.pinId);
      const animated = Boolean(layer.tracks[pinProp(drag.pinId, 'x')]?.length);
      if (!store.autoKey && !animated) next = updateLayer(base, layer.id, { pins: layer.pins.map((pin) => (pin.id === pinRest.id ? { ...pin, x: lx, y: ly } : pin)) });
      else next = editProp(editProp(base, layer.id, pinProp(drag.pinId, 'x'), t, lx, { autoKey: true }), layer.id, pinProp(drag.pinId, 'y'), t, ly, { autoKey: true });
    } else if (drag.kind === 'node') {
      const [lx, ly] = documentToLocal(base, layer, t, p[0], p[1]);
      const [bx, by] = latticeNodePosition(layer.lattice, drag.node);
      next = editProp(editProp(base, layer.id, latProp(drag.node, 'x'), t, lx - bx, { autoKey: true }), layer.id, latProp(drag.node, 'y'), t, ly - by, { autoKey: true });
    }
    if (next !== base) store.preview(next);
  }

  up(event) {
    this.pointers.delete(event.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    if (this.drag) { try { this.overlay.releasePointerCapture(event.pointerId); } catch { /* ya liberado */ } }
    this.drag = null;
  }
}

export function isTyping(event) {
  const tag = event.target?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}
