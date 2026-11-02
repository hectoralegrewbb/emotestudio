import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { zipSync, unzipSync } from '../vendor/fflate.js';
import * as psdLib from '../vendor/psd.js';
import { buildDocFromTree, importOra, importPsd, trimImage } from '../src/io/importers.js';
import { loadProject, saveProject } from '../src/io/project.js';
import { exportAnimation } from '../src/io/exporter.js';
import { decodePng, encodePng } from '../src/io/png.js';
import { addPin, getLayer, setKeyframe } from '../src/core/docModel.js';
import { evaluateFrame } from '../src/core/pose.js';
import { decodePng as dec } from '../src/io/png.js';

const rect = (w, h, [r, g, b, a], hole = null) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const inside = !hole || !(x >= hole[0] && x < hole[2] && y >= hole[1] && y < hole[3]);
    if (inside) data.set([r, g, b, a], (y * w + x) * 4);
  }
  return { data, width: w, height: h };
};

// ---- PSD: grupo con 2 capas (una oculta con multiply, una recortada) + máscara ----
const psd = {
  width: 100, height: 80, imageData: rect(100, 80, [0, 0, 0, 0]),
  children: [
    { name: 'fondo', left: 0, top: 0, imageData: rect(100, 80, [250, 220, 230, 255]) },
    { name: 'cabeza', children: [
      { name: 'piel', left: 20, top: 10, imageData: rect(40, 40, [240, 190, 170, 255]) },
      { name: 'sombra', left: 10, top: 5, blendMode: 'multiply', clipping: true, opacity: 0.8, imageData: rect(60, 60, [150, 120, 160, 255]) },
      { name: 'oculta', hidden: true, left: 0, top: 0, imageData: rect(10, 10, [0, 0, 0, 255]) },
    ] },
    { name: 'vacia', left: 0, top: 0, imageData: rect(10, 10, [0, 0, 0, 0]) },
  ],
};
const psdBytes = psdLib.writePsd(psd, { generateThumbnail: false, noBackground: true });
const tree = importPsd(psdBytes);
assert.equal(tree.width, 100);
assert.equal(tree.children.length, 3);
const doc = buildDocFromTree(tree, { name: 'prueba', meshCell: 10 });
const names = doc.layers.map((l) => `${l.kind}:${l.name}`);
assert.deepEqual(names, ['image:fondo', 'null:cabeza', 'image:piel', 'image:sombra', 'image:oculta'], 'grupo → capa nula; capa vacía omitida');
const head = doc.layers.find((l) => l.name === 'cabeza');
const sombra = doc.layers.find((l) => l.name === 'sombra');
assert.equal(doc.layers.find((l) => l.name === 'piel').parent, head.id);
assert.equal(sombra.blend, 'multiply');
assert.ok(Math.abs(sombra.base.op - 0.8) < 0.01);
assert.equal(doc.layers.find((l) => l.name === 'oculta').visible, false);
// la sombra recortada a la piel: tras el recorte solo queda el área de la piel (40×40 en (20,10))
assert.equal(sombra.w, 40); assert.equal(sombra.h, 40); assert.equal(sombra.x, 20); assert.equal(sombra.y, 10);

// ---- ORA: zip con stack.xml (arriba → abajo) ----
{
  const decode = (bytes) => dec(bytes);
  const png = (w, h, c) => encodePng(rect(w, h, c).data, w, h);
  const stack = `<?xml version="1.0"?><image w="64" h="48"><stack><layer name="ojo &amp; brillo" src="data/ojo.png" x="30" y="20" visibility="visible" opacity="1.0"/><stack name="cabeza"><layer name="cara" src="data/cara.png" x="10" y="6" visibility="hidden" opacity="0.5" composite-op="svg:multiply"/></stack></stack></image>`;
  const ora = zipSync({ mimetype: new TextEncoder().encode('image/openraster'), 'stack.xml': new TextEncoder().encode(stack), 'data/ojo.png': png(8, 8, [0, 0, 0, 255]), 'data/cara.png': png(40, 36, [255, 200, 180, 255]) });
  const t = await importOra(ora, decode);
  assert.equal(t.width, 64);
  // orden de abajo hacia arriba: el grupo primero, el ojo arriba de todo
  assert.deepEqual(t.children.map((c) => c.name), ['cabeza', 'ojo & brillo']);
  assert.equal(t.children[0].children[0].blend, 'multiply');
  assert.equal(t.children[0].children[0].visible, false);
  assert.equal(t.children[1].image.width, 8);
  const d = buildDocFromTree(t);
  assert.equal(d.layers.filter((l) => l.kind === 'image').length, 2);
}

// ---- trim ----
{
  const img = rect(20, 20, [0, 0, 0, 0]);
  for (let y = 5; y < 9; y += 1) for (let x = 7; x < 12; x += 1) img.data[(y * 20 + x) * 4 + 3] = 255;
  const r = trimImage(img);
  assert.deepEqual([r.dx, r.dy, r.image.width, r.image.height], [7, 5, 5, 4]);
  assert.equal(trimImage(rect(5, 5, [1, 2, 3, 0])), null);
}

// ---- proyecto: guardar/cargar conserva animación, pines y píxeles ----
{
  let d = doc;
  const skin = d.layers.find((l) => l.name === 'piel');
  let pin;
  [d, pin] = addPin(d, skin.id, 10, 10);
  d = setKeyframe(d, skin.id, `pin.${pin.id}.x`, 10, 25, 'overshoot');
  const bytes = saveProject(d);
  const back = loadProject(bytes);
  assert.equal(back.layers.length, d.layers.length);
  assert.deepEqual(getLayer(back, skin.id).tracks, getLayer(d, skin.id).tracks);
  assert.deepEqual([...back.assets[skin.assetId].data.slice(0, 16)], [...d.assets[skin.assetId].data.slice(0, 16)]);
  const a = evaluateFrame(d, 10).map((i) => [...i.positions]);
  const b = evaluateFrame(back, 10).map((i) => [...i.positions]);
  assert.deepEqual(b, a, 'la animación evaluada es idéntica tras guardar/cargar');
  assert.ok(Object.keys(unzipSync(bytes)).includes('project.json'));
}

// ---- exportador con render simulado ----
{
  const d = { ...doc, duration: 6, fps: 12, loop: true, name: 'mi emote' };
  const renders = [];
  const renderFrame = async (t) => { renders.push(t); return rect(64, 64, [200, 30, 60, 255], [0, 0, 32, 64]); }; // mitad izquierda transparente
  const gif = await exportAnimation(d, renderFrame, { format: 'gif', supersample: 2 });
  assert.equal(gif.frames, 6);
  assert.deepEqual(renders, [0, 1, 2, 3, 4, 5]);
  assert.equal(gif.width, 32);
  assert.equal(gif.name, 'mi_emote.gif');
  const apng = await exportAnimation(d, renderFrame, { format: 'apng', supersample: 1 });
  const first = decodePng(apng.bytes);
  assert.equal(first.data[3], 0, 'transparencia conservada en APNG');
  assert.equal(first.data[(0 * 64 + 40) * 4 + 3], 255);
  const zip = await exportAnimation(d, renderFrame, { format: 'zip', supersample: 1 });
  assert.equal(Object.keys(unzipSync(zip.bytes)).length, 6);
  const png = await exportAnimation(d, renderFrame, { format: 'png', currentFrame: 3, supersample: 1 });
  assert.equal(png.frames, 1);
  const sheet = await exportAnimation(d, renderFrame, { format: 'sheet', supersample: 1, columns: 3 });
  assert.equal(sheet.width, 192); assert.equal(sheet.height, 128);
  const partial = await exportAnimation(d, renderFrame, { format: 'gif', supersample: 1, start: 2, end: 4 });
  assert.equal(partial.frames, 3);
}
void readFileSync;
console.log('io ok');
