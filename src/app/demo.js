// Emote de ejemplo dibujado por código (sin archivos externos): sirve para probar pines, jaula, modificadores, partículas y exportación.
import { addLayer, addModifier, addPin, createDocument, createEmitterLayer, createImageLayer, createNullLayer, enableLattice, latProp, pinProp, setKeyframe, setParent, updateLayer, updateModifier, newId } from '../core/docModel.js';
import { makeCanvasAsset, makeSprite } from '../ui/sprites.js';
import { addFx, addNodeInstance, createNodeDefinition, setClip } from '../core/nodes.js';
import { fxProp } from '../core/nodeFx.js';

const art = (w, h, draw) => makeCanvasAsset(w, h, draw);

export function createDemoDocument() {
  let doc = createDocument({ name: 'Ejemplo', width: 320, height: 320, fps: 24, duration: 48 });
  const add = (name, asset, x, y, parent = null, extra = {}) => {
    const assetId = newId('A');
    doc.assets[assetId] = asset;
    const layer = { ...createImageLayer(doc, { name, assetId, asset, x, y, meshCell: extra.cell ?? 12, parent }), ...extra.patch };
    doc = addLayer(doc, layer);
    return layer;
  };
  const head = createNullLayer({ name: 'Cabeza', x: 160, y: 250 });
  doc = addLayer(doc, head);

  const hairBack = add('Pelo atrás', art(260, 250, (c) => { c.fillStyle = '#8a5a44'; c.strokeStyle = '#3a2218'; c.lineWidth = 6; c.beginPath(); c.ellipse(130, 130, 118, 112, 0, 0, Math.PI * 2); c.fill(); c.stroke(); }), 30, 40, head.id, { cell: 14 });
  const face = add('Cara', art(200, 190, (c) => {
    c.fillStyle = '#ffe3d0'; c.strokeStyle = '#3a2218'; c.lineWidth = 5; c.beginPath(); c.ellipse(100, 95, 92, 86, 0, 0, Math.PI * 2); c.fill(); c.stroke();
  }), 60, 95, head.id, { cell: 14 });
  const blush = add('Mejillas', art(180, 40, (c) => { c.fillStyle = 'rgba(255,120,150,.55)'; [[28, 20], [152, 20]].forEach(([x, y]) => { c.beginPath(); c.ellipse(x, y, 20, 11, 0, 0, Math.PI * 2); c.fill(); }); }), 70, 175, head.id, { cell: 10 });
  const eyes = (open) => art(150, 50, (c) => {
    [[34, 25], [116, 25]].forEach(([x, y]) => {
      if (open) {
        c.fillStyle = '#fff'; c.strokeStyle = '#3a2218'; c.lineWidth = 4; c.beginPath(); c.ellipse(x, y, 20, 22, 0, 0, Math.PI * 2); c.fill(); c.stroke();
        c.fillStyle = '#ff6fa5'; c.beginPath(); c.ellipse(x, y + 2, 13, 16, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#5cd6e6'; c.beginPath(); c.ellipse(x, y + 8, 11, 7, 0, 0, Math.PI); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(x - 5, y - 5, 4, 0, Math.PI * 2); c.fill();
      } else {
        c.strokeStyle = '#3a2218'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.arc(x, y - 4, 16, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
      }
    });
  });
  const eyesOpen = add('Ojos abiertos', eyes(true), 85, 125, head.id, { cell: 10 });
  const eyesClosed = add('Ojos cerrados', eyes(false), 85, 125, head.id, { cell: 10, patch: { visible: true } });
  const mouth = add('Boca', art(60, 36, (c) => { c.strokeStyle = '#3a2218'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.arc(30, 8, 18, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke(); }), 130, 185, head.id, { cell: 8 });
  const fringe = add('Flequillo', art(220, 90, (c) => {
    c.fillStyle = '#8a5a44'; c.strokeStyle = '#3a2218'; c.lineWidth = 5; c.beginPath(); c.moveTo(6, 40); c.bezierCurveTo(20, -10, 200, -10, 214, 40);
    for (let i = 0; i < 5; i += 1) c.lineTo(214 - (i + 1) * 42, 62 + (i % 2) * 24);
    c.closePath(); c.fill(); c.stroke();
    c.fillStyle = '#ff9bc2'; c.beginPath(); c.ellipse(170, 22, 20, 9, -0.5, 0, Math.PI * 2); c.fill(); c.stroke();
  }), 50, 70, head.id, { cell: 10 });
  const antlerL = add('Cuerno izq.', art(60, 70, (c) => { c.strokeStyle = '#3a2218'; c.fillStyle = '#6b4636'; c.lineWidth = 5; c.beginPath(); c.moveTo(50, 66); c.quadraticCurveTo(20, 40, 14, 8); c.quadraticCurveTo(40, 22, 54, 52); c.closePath(); c.fill(); c.stroke(); }), 36, 38, head.id, { cell: 10 });
  const antlerR = add('Cuerno der.', art(60, 70, (c) => { c.strokeStyle = '#3a2218'; c.fillStyle = '#6b4636'; c.lineWidth = 5; c.beginPath(); c.moveTo(10, 66); c.quadraticCurveTo(40, 40, 46, 8); c.quadraticCurveTo(20, 22, 6, 52); c.closePath(); c.fill(); c.stroke(); }), 224, 38, head.id, { cell: 10 });

  // --- animación ---
  // cabeza: cabeceo + balanceo (keyframes con rebote) y respiración suave
  doc = setKeyframe(doc, head.id, 'rot', 0, -3, 'easeInOut');
  doc = setKeyframe(doc, head.id, 'rot', 24, 3, 'easeInOut');
  doc = setKeyframe(doc, head.id, 'ty', 0, 0, 'easeInOut');
  doc = setKeyframe(doc, head.id, 'ty', 12, -6, 'easeInOut');
  doc = setKeyframe(doc, head.id, 'ty', 24, 0, 'easeInOut');
  doc = setKeyframe(doc, head.id, 'ty', 36, -6, 'easeInOut');
  // parpadeo: ojos abiertos ↔ cerrados con escalones (hold)
  [[0, 1, 0], [30, 0, 1], [33, 1, 0]].forEach(([t, o, c]) => {
    doc = setKeyframe(doc, eyesOpen.id, 'op', t, o, 'hold');
    doc = setKeyframe(doc, eyesClosed.id, 'op', t, c, 'hold');
  });
  // boca: sonrisa que se estira (escala con rebote)
  doc = setKeyframe(doc, mouth.id, 'sx', 0, 1, 'overshoot');
  doc = setKeyframe(doc, mouth.id, 'sx', 14, 1.25, 'overshoot');
  doc = setKeyframe(doc, mouth.id, 'sx', 28, 1, 'overshoot');
  // flequillo: tres pines (dos anclas y una punta que se balancea) + jaula en las mejillas
  let pinTip;
  let r;
  [doc] = addPin(doc, fringe.id, 20, 20);
  [doc] = addPin(doc, fringe.id, 200, 20);
  [doc, pinTip] = addPin(doc, fringe.id, 110, 80);
  doc = updateLayer(doc, fringe.id, { pinMode: 'rigid' });
  doc = addModifier(doc, fringe.id, 'wave');
  r = doc.layers.find((l) => l.id === fringe.id).modifiers[0];
  doc = updateModifier(doc, fringe.id, r.id, { prop: pinProp(pinTip.id, 'x'), amp: 9, cycles: 2, phase: 0 });
  // cuernos: siguen a la cabeza con retraso (se mueven como «colgando»)
  [antlerL, antlerR].forEach((antler) => {
    doc = updateLayer(doc, antler.id, { pivot: [antler.id === antlerL.id ? 86 : 254, 100] });
    doc = addModifier(doc, antler.id, 'follow');
    const m = doc.layers.find((l) => l.id === antler.id).modifiers[0];
    doc = updateModifier(doc, antler.id, m.id, { prop: 'rot', source: head.id, sourceProp: 'rot', delay: 4, gain: -1.8 });
  });
  // mejillas: jaula que respira
  doc = enableLattice(doc, blush.id, 4, 1);
  [0, 24, 48].forEach((t, i) => { doc = setKeyframe(doc, blush.id, latProp(7, 'y'), t, i === 1 ? -3 : 0, 'easeInOut'); });
  doc = setParent(doc, hairBack.id, head.id);
  void face;
  // corazones que flotan
  const spriteId = newId('A');
  doc.assets[spriteId] = makeSprite('corazon');
  const hearts = createEmitterLayer({ name: 'Corazones', assetId: spriteId, asset: doc.assets[spriteId], x: 262, y: 70, parent: null });
  hearts.emitter = { ...hearts.emitter, count: 5, life: 34, angle: -75, spread: 35, speed: 1.5, size0: 0.4, size1: 0.8, radius: 10, spin: 0, gravity: 0 };
  doc = addLayer(doc, hearts);
  return doc;
}

// Ejemplo con nodos: el emote de siempre más un nodo «Destello» (una estrella que pulsa) usado dos veces con distinto
// desfase, velocidad y efectos. Editar el nodo por dentro cambia las dos instancias.
export function createNodesDemoDocument() {
  let doc = createDemoDocument();
  const assetId = newId('A');
  doc.assets[assetId] = makeSprite('brillo');
  const star = createImageLayer(doc, { name: 'Estrella', assetId, asset: doc.assets[assetId], x: 0, y: 0, meshCell: 16 });
  let def;
  [doc, def] = createNodeDefinition(doc, { name: 'Destello', duration: 24, fps: 24, loop: true, layers: [star] });
  const inner = doc.nodes[def.id].layers[0];
  // pulso: escala y opacidad con rebote, bucle perfecto (el último cuadro repite el primero)
  let scoped = { ...doc, layers: [inner] };
  scoped = setKeyframe(scoped, inner.id, 'sx', 0, 0.4, 'overshoot');
  scoped = setKeyframe(scoped, inner.id, 'sx', 12, 1.1, 'overshoot');
  scoped = setKeyframe(scoped, inner.id, 'sx', 24, 0.4, 'overshoot');
  scoped = setKeyframe(scoped, inner.id, 'sy', 0, 0.4, 'overshoot');
  scoped = setKeyframe(scoped, inner.id, 'sy', 12, 1.1, 'overshoot');
  scoped = setKeyframe(scoped, inner.id, 'sy', 24, 0.4, 'overshoot');
  scoped = setKeyframe(scoped, inner.id, 'rot', 0, 0, 'linear');
  scoped = setKeyframe(scoped, inner.id, 'rot', 24, 90, 'linear');
  scoped = updateLayer(scoped, inner.id, { pivot: [inner.x + inner.w / 2, inner.y + inner.h / 2] });
  doc = { ...doc, nodes: { ...doc.nodes, [def.id]: { ...doc.nodes[def.id], layers: scoped.layers } } };
  const place = (x, y, start, speed, glowRadius) => {
    let layer;
    [doc, layer] = addNodeInstance(doc, def.id, { time: start });
    doc = updateLayer(doc, layer.id, { name: `Destello ${Math.round(x)}`, base: { ...layer.base, tx: x - layer.pivot[0], ty: y - layer.pivot[1] } });
    doc = setClip(doc, layer.id, { speed });
    let fx;
    [doc, fx] = addFx(doc, layer.id, 'glow');
    doc = setKeyframe(doc, layer.id, fxProp(fx.id, 'radius'), 0, 2, 'easeInOut');
    doc = setKeyframe(doc, layer.id, fxProp(fx.id, 'radius'), 24, glowRadius, 'easeInOut');
    doc = setKeyframe(doc, layer.id, fxProp(fx.id, 'radius'), 48, 2, 'easeInOut');
    return layer;
  };
  place(60, 60, 0, 1, 10);
  place(250, 150, 6, 1.5, 6);
  return doc;
}
