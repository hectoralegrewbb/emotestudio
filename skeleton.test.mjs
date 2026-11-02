import assert from 'node:assert/strict';
import { apply, canParent, identity, invert, localDelta, multiply } from '../src/core/skeleton.js';
import { addLayer, addModifier, addPin, createDocument, createEmitterLayer, createImageLayer, createNullLayer, deleteKeyframe, editProp, enableLattice, getLayer, isKeyed, latProp, moveKeyframe, pinProp, regenerateMesh, removeLayer, removePin, setKeyframe, setParent, updateLayer, updateModifier } from '../src/core/docModel.js';
import { evaluateFrame, propValue, worldState } from '../src/core/pose.js';

const close = (a, b, tol = 1e-4, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);

// ---- matrices ----
{
  const m = localDelta({ tx: 5, ty: -2, rot: 90, sx: 2, sy: 2 }, [10, 10]);
  const inv = invert(m);
  const [x, y] = apply(inv, ...apply(m, 3, 7));
  close(x, 3); close(y, 7);
  assert.deepEqual(multiply(identity(), m).map((v) => Math.round(v * 1e6) / 1e6), m.map((v) => Math.round(v * 1e6) / 1e6));
  // el pivote queda fijo al rotar/escalar
  const r = localDelta({ rot: 33, sx: 1.5, sy: 0.7 }, [40, 25]);
  const [px, py] = apply(r, 40, 25);
  close(px, 40); close(py, 25);
  // 90° alrededor del origen: (1,0) → (0,1)
  const q = apply(localDelta({ rot: 90 }, [0, 0]), 1, 0);
  close(q[0], 0); close(q[1], 1);
}

// ---- documento de prueba: dos capas 40×40 opacas ----
const solid = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255) });
let doc = createDocument({ width: 200, height: 200, fps: 24, duration: 24 });
const a = createImageLayer(doc, { name: 'cabeza', assetId: 'A', asset: solid(40, 40), x: 20, y: 20, meshCell: 20 });
const b = createImageLayer(doc, { name: 'ojo', assetId: 'B', asset: solid(10, 10), x: 30, y: 30, meshCell: 5 });
doc = addLayer(addLayer(doc, a), b);
doc.assets = { A: solid(40, 40), B: solid(10, 10) };

// sin animación: posiciones de reposo
{
  const items = evaluateFrame(doc, 0);
  assert.equal(items.length, 2);
  assert.deepEqual([...items[0].positions.slice(0, 2)], [20, 20]);
  assert.deepEqual([...items[0].uvs.slice(0, 2)], [0, 0]);
}
// parentar ojo → cabeza y rotar la cabeza 90° alrededor de su pivote (40,40): el ojo la acompaña
doc = setParent(doc, b.id, a.id);
assert.equal(setParent(doc, a.id, b.id), doc, 'no permite ciclos');
assert.equal(canParent(doc.layers, a.id, b.id), false);
doc = setKeyframe(doc, a.id, 'rot', 0, 0, 'linear');
doc = setKeyframe(doc, a.id, 'rot', 12, 90, 'linear');
{
  const w = worldState(doc, b.id, 12);
  const [x, y] = apply(w.matrix, 30, 30); // esquina del ojo en reposo
  // rotación de +90° (x→y) alrededor de (40,40): (30,30) → (50,30)
  close(x, 50, 1e-3); close(y, 30, 1e-3);
  const wb = worldState(doc, a.id, 0);
  const [x0, y0] = apply(wb.matrix, 30, 30);
  close(x0, 30); close(y0, 30);
}
// opacidad y visibilidad heredadas
doc = editProp(doc, a.id, 'op', 0, 0.5, { autoKey: false });
close(worldState(doc, b.id, 0).opacity, 0.5);
doc = updateLayer(doc, a.id, { visible: false });
assert.equal(evaluateFrame(doc, 0).length, 0, 'ocultar al padre oculta a los hijos');
doc = updateLayer(doc, a.id, { visible: true });

// ---- pines: anclas + pin animado deforman la malla; los keys quedan en pistas pin.<id>.x/y ----
{
  let d = doc;
  let pinTop;
  [d, pinTop] = addPin(d, a.id, 20, 0);
  let anchor;
  [d, anchor] = addPin(d, a.id, 20, 40);
  d = setKeyframe(d, a.id, pinProp(pinTop.id, 'x'), 0, 20, 'linear');
  d = setKeyframe(d, a.id, pinProp(pinTop.id, 'x'), 12, 35, 'linear');
  d = setKeyframe(d, a.id, 'rot', 0, 0, 'linear'); // sin rotación para aislar el efecto
  d = setKeyframe(d, a.id, 'rot', 12, 0, 'linear');
  const rest = evaluateFrame(d, 0)[0];
  const moved = evaluateFrame(d, 12)[0];
  let max = 0;
  for (let i = 0; i < rest.positions.length; i += 1) max = Math.max(max, Math.abs(rest.positions[i] - moved.positions[i]));
  assert.ok(max > 5, `el pin arrastrado deforma la malla (${max})`);
  // vértice sobre el ancla queda fijo
  let found = false;
  for (let i = 0; i < moved.positions.length; i += 2) if (Math.abs(rest.positions[i] - 40) < 1e-3 && Math.abs(rest.positions[i + 1] - 60) < 1e-3) { close(moved.positions[i], 40, 1e-2); close(moved.positions[i + 1], 60, 1e-2); found = true; }
  assert.ok(found);
  d = removePin(d, a.id, pinTop.id);
  assert.equal(Object.keys(getLayer(d, a.id).tracks).some((k) => k.startsWith('pin.')), false, 'quitar pin borra sus pistas');
  void anchor;
}

// ---- jaula ----
{
  let d = deleteKeyframe(deleteKeyframe(doc, a.id, 'rot', 0), a.id, 'rot', 12);
  d = enableLattice(d, a.id, 2, 2);
  const lat = getLayer(d, a.id).lattice;
  assert.equal(lat.cols, 2);
  d = setKeyframe(d, a.id, latProp(4, 'x'), 0, 0, 'linear');
  d = setKeyframe(d, a.id, latProp(4, 'x'), 12, 10, 'linear');
  const r0 = evaluateFrame(d, 0)[0].positions;
  const r1 = evaluateFrame(d, 12)[0].positions;
  let max = 0;
  for (let i = 0; i < r0.length; i += 1) max = Math.max(max, Math.abs(r0[i] - r1[i]));
  assert.ok(max > 1 && max <= 10.01, `la jaula mueve la malla sin exceder el offset (${max})`);
}

// ---- keyframes: editProp, mover, borrar ----
{
  let d = editProp(doc, b.id, 'tx', 5, 12);
  assert.ok(isKeyed(getLayer(d, b.id), 'tx', 5));
  d = moveKeyframe(d, b.id, 'tx', 5, 8);
  assert.ok(isKeyed(getLayer(d, b.id), 'tx', 8));
  d = deleteKeyframe(d, b.id, 'tx', 8);
  assert.deepEqual(getLayer(d, b.id).tracks.tx.map((k) => k.t), [0], 'queda solo el ancla de reposo en t = 0');
}

// ---- modificadores ----
{
  let d = addModifier(doc, b.id, 'wave');
  const mod = getLayer(d, b.id).modifiers[0];
  d = updateModifier(d, b.id, mod.id, { prop: 'ty', amp: 4, cycles: 2, phase: 0 });
  const bb = getLayer(d, b.id);
  close(propValue(d, bb, 'ty', 0), 0);
  close(propValue(d, bb, 'ty', 3), 4, 1e-6, 'cuarto de ciclo de 12 cuadros = pico'); // 2 ciclos en 24 → pico en t=3
  close(propValue(d, bb, 'ty', 24), propValue(d, bb, 'ty', 0), 1e-9, 'periódico');
  // follow: copia con retraso el movimiento de otra capa
  d = setKeyframe(d, a.id, 'tx', 0, 0, 'linear');
  d = setKeyframe(d, a.id, 'tx', 12, 24, 'linear');
  d = addModifier(d, b.id, 'follow');
  const f = getLayer(d, b.id).modifiers[1];
  d = updateModifier(d, b.id, f.id, { prop: 'tx', source: a.id, sourceProp: 'tx', delay: 6, gain: 0.5 });
  close(propValue(d, getLayer(d, b.id), 'tx', 12), 0.5 * 12, 1e-6, 'sigue con 6 cuadros de retraso y mitad de amplitud');
}

// ---- partículas: periódicas y deterministas ----
{
  const spark = { width: 8, height: 8, data: new Uint8ClampedArray(8 * 8 * 4).fill(255) };
  let d = doc;
  d.assets = { ...d.assets, S: spark };
  const em = createEmitterLayer({ assetId: 'S', asset: spark, x: 100, y: 100 });
  d = addLayer(d, em);
  const frame = (t) => evaluateFrame(d, t).find((item) => item.layerId === em.id);
  const f0 = frame(0);
  const fD = frame(24);
  assert.ok(f0 && f0.indices.length > 0);
  assert.deepEqual([...f0.positions], [...fD.positions], 'bucle perfecto: t = 0 igual a t = duración');
  assert.deepEqual([...frame(7).positions], [...frame(7).positions], 'determinista');
  // todas las partículas arrancan cerca del emisor y suben (ángulo −90°)
  const first = frame(2);
  for (let i = 1; i < first.positions.length; i += 2) assert.ok(first.positions[i] < 125);
}

// ---- eliminar capa reasigna hijos; regenerar malla conserva pines ----
{
  const d = removeLayer(doc, a.id);
  assert.equal(getLayer(d, b.id).parent, null);
  let d2;
  [d2] = addPin(doc, a.id, 10, 10);
  d2 = regenerateMesh(d2, a.id, 10);
  assert.equal(getLayer(d2, a.id).pins.length, 1);
  assert.ok(getLayer(d2, a.id).mesh.vertices.length >= getLayer(doc, a.id).mesh.vertices.length);
}
console.log('skeleton/pose ok');

// ---- selección y arrastre ----
{
  const { pickLayer, worldToLocalDelta, documentToLocal, localToDocument } = await import('../src/core/pick.js');
  const { History } = await import('../src/core/history.js');
  const { editProp } = await import('../src/core/docModel.js');
  const solid = (w, h, a = 255) => { const data = new Uint8ClampedArray(w * h * 4); for (let i = 3; i < data.length; i += 4) data[i] = a; return { width: w, height: h, data }; };
  let d = createDocument({ width: 200, height: 200, duration: 24 });
  d.assets = { A: solid(40, 40), B: solid(20, 20) };
  const la = createImageLayer(d, { name: 'abajo', assetId: 'A', asset: d.assets.A, x: 20, y: 20, meshCell: 20 });
  const lb = createImageLayer(d, { name: 'arriba', assetId: 'B', asset: d.assets.B, x: 30, y: 30, meshCell: 10 });
  d = addLayer(addLayer(d, la), lb);
  assert.equal(pickLayer(d, evaluateFrame(d, 0), 35, 35), lb.id, 'gana la de arriba');
  assert.equal(pickLayer(d, evaluateFrame(d, 0), 25, 25), la.id);
  assert.equal(pickLayer(d, evaluateFrame(d, 0), 150, 150), null);
  // los píxeles transparentes no se seleccionan
  d.assets.B = solid(20, 20, 0);
  assert.equal(pickLayer(d, evaluateFrame(d, 0), 35, 35), la.id, 'alfa 0 deja pasar el clic');
  d.assets.B = solid(20, 20);
  // la selección sigue a la animación
  d = editProp(d, lb.id, 'tx', 12, 100);
  assert.equal(pickLayer(d, evaluateFrame(d, 12), 35, 35), la.id);
  assert.equal(pickLayer(d, evaluateFrame(d, 12), 135, 35), lb.id);
  // primer keyframe en t>0 ancla el reposo en t=0
  assert.equal(getLayer(d, lb.id).tracks.tx[0].t, 0);
  assert.equal(getLayer(d, lb.id).tracks.tx[0].v, 0);
  close(propValue(d, getLayer(d, lb.id), 'tx', 6), 50, 1e-6, 'a mitad, mitad del recorrido');
  // arrastre con padre rotado 90°: mover «a la derecha» en pantalla = mover en el espacio local del padre
  let e = setParent(d, lb.id, la.id);
  e = setKeyframe(e, la.id, 'rot', 0, 90, 'linear');
  const [lx, ly] = worldToLocalDelta(e, lb.id, 0, 10, 0);
  close(lx, 0, 1e-6); close(ly, -10, 1e-6, 'derecha en pantalla = −Y local con padre girado 90°');
  // ida y vuelta documento ↔ local
  const [qx, qy] = documentToLocal(e, getLayer(e, lb.id), 0, 70, 50);
  const [bx, by] = localToDocument(e, getLayer(e, lb.id), 0, qx, qy);
  close(bx, 70, 1e-6); close(by, 50, 1e-6);
  // historial
  const h = new History();
  h.push('a'); h.push('b');
  assert.equal(h.undo('c'), 'b');
  assert.equal(h.undo('b'), 'a');
  assert.equal(h.undo('a'), null);
  assert.equal(h.redo('a'), 'b');
  h.push('z');
  assert.equal(h.canRedo, false, 'una edición nueva descarta el futuro');
  console.log('pick/history ok');
}

// ---- preajustes: bucle perfecto ----
{
  const { applyPreset, presetList } = await import('../src/core/presets.js');
  const solid = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255) });
  let d = createDocument({ width: 200, height: 200, duration: 24 });
  d.assets = { A: solid(20, 20) };
  const l = createImageLayer(d, { name: 'x', assetId: 'A', asset: d.assets.A, x: 10, y: 10, meshCell: 10 });
  d = addLayer(d, l);
  for (const [id] of presetList) {
    const e = applyPreset(d, l.id, id);
    const layer = getLayer(e, l.id);
    assert.ok(Object.keys(layer.tracks).length > 0, `${id} crea pistas`);
    for (const prop of Object.keys(layer.tracks)) {
      close(propValue(e, layer, prop, 0), propValue(e, layer, prop, 24), 1e-6, `${id}/${prop}: t=0 y t=duración coinciden`);
    }
  }
  console.log('presets ok');
}

// ---- carpetas y bloqueo ----
{
  const { addFolder, isLocked, isHiddenByFolder, removeFolder, setFolderParent, setLayerFolder, setLocked, updateFolder, folderChain } = await import('../src/core/docModel.js');
  const solid = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255) });
  let d = createDocument({ width: 100, height: 100, duration: 24 });
  d.assets = { A: solid(20, 20) };
  const x = createImageLayer(d, { name: 'x', assetId: 'A', asset: d.assets.A, x: 10, y: 10, meshCell: 10 });
  const y = createImageLayer(d, { name: 'y', assetId: 'A', asset: d.assets.A, x: 40, y: 10, meshCell: 10 });
  d = addLayer(addLayer(d, x), y);
  let outer; let inner;
  [d, outer] = addFolder(d, 'Cara');
  [d, inner] = addFolder(d, 'Ojos', outer.id);
  d = setLayerFolder(d, x.id, inner.id);
  assert.equal(folderChain(d, inner.id).length, 2);
  assert.equal(isLocked(d, x.id), false);
  d = updateFolder(d, outer.id, { locked: true });
  assert.equal(isLocked(d, x.id), true, 'bloquear la carpeta de arriba bloquea a los de adentro (anidado)');
  assert.equal(isLocked(d, y.id), false, 'fuera de la carpeta no se bloquea');
  d = updateFolder(d, outer.id, { locked: false });
  d = setLocked(d, [y.id], true);
  assert.equal(isLocked(d, y.id), true);
  // carpeta oculta: las capas no se dibujan (también anidadas)
  d = updateFolder(d, outer.id, { visible: false });
  assert.equal(isHiddenByFolder(d, getLayer(d, x.id)), true);
  assert.equal(evaluateFrame(d, 0).some((i) => i.layerId === x.id), false);
  assert.equal(evaluateFrame(d, 0).some((i) => i.layerId === y.id), true);
  // sin ciclos de carpetas
  assert.equal(setFolderParent(d, outer.id, inner.id), d);
  // borrar carpeta: el contenido sube al nivel de arriba
  const e = removeFolder(d, inner.id);
  assert.equal(getLayer(e, x.id).folder, outer.id);
  assert.equal(removeFolder(e, outer.id).layers.find((l) => l.id === x.id).folder, null);
  console.log('folders/lock ok');
}
