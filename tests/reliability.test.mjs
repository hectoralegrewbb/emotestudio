import assert from 'node:assert/strict';
import { Store } from '../src/app/store.js';
import { createDocument, createNullLayer, addLayer } from '../src/core/docModel.js';
import { exportAnimation, exportPlan, frameTimes } from '../src/io/exporter.js';
import { validateProject, saveProject, loadProject } from '../src/io/project.js';
import { floodFill, separateRegions } from '../src/core/segment.js';
import { createPoseClient } from '../src/app/poseClient.js';

const first = createDocument(), second = { ...first, name: 'Edición' };
const store = new Store(first);
store.commit(second); store.markSaved(); store.undo(); assert.equal(store.dirty, true);
store.redo(); assert.equal(store.dirty, false);
store.commit(second); assert.equal(store.history.past.length, 1, 'commit idéntico no agrega historial');
store.playing = true; store.wandRegion = {}; store.replace(first);
assert.equal(store.playing, false); assert.equal(store.wandRegion, null);
store.wandRegion = {}; store.select('capa'); assert.equal(store.wandRegion, null);
assert.throws(() => frameTimes(first, { step: 0 }), /Paso/);
assert.throws(() => frameTimes(first, { end: Infinity }), /final/);
assert.throws(() => frameTimes(first, { start: 5, end: 2 }), /final/);
assert.throws(() => exportPlan(first, { size: 2048, supersample: 4 }), /memoria/);
assert.throws(() => exportPlan(first, { format: '__proto__' }), /Formato/);
const abort = new AbortController(); let rendered = 0;
await assert.rejects(exportAnimation(first, async () => {
  rendered++; abort.abort(); return { width: 8, height: 8, data: new Uint8Array(256) };
}, { format: 'gif', size: 8, supersample: 1, signal: abort.signal }), /cancelada/);
assert.equal(rendered, 1);
assert.deepEqual(exportPlan(first, { format: 'webp', currentFrame: 17 }).times, [17]);
assert.deepEqual(exportPlan(first, { format: 'png', currentFrame: 48 }).times, [47]);
assert.throws(() => validateProject({ ...first, width: -1 }), /cabecera/);
let cycle = addLayer(first, createNullLayer()); cycle.layers[0].parent = cycle.layers[0].id;
assert.throws(() => validateProject(cycle), /circular/);
assert.deepEqual(loadProject(saveProject(first)), first);
// Colores graduales: floodFill por semilla podía reclamar píxeles de otra región.
const data = new Uint8ClampedArray([0, 0, 0, 255, 60, 60, 60, 255, 120, 120, 120, 255]);
const regions = separateRegions(data, 3, 1, 25, 1);
const coverage = new Uint8Array(3);
for (const region of regions) region.mask.forEach((v, i) => { coverage[i] += v; });
assert.deepEqual([...coverage], [1, 1, 1]);
assert.equal(floodFill(data, 3, 1, 3, 0), null, 'coordenada fuera de ancho no envuelve');
assert.equal(floodFill(data, 3, 1, -1, 1), null);
// Worker fallido: rechaza pendientes y usa fallback en los llamados siguientes.
let sent = [], terminated = 0, mock;
globalThis.Worker = class {
  constructor() { mock = this; }
  postMessage(m) { sent.push(m); }
  terminate() { terminated++; }
};
const client = createPoseClient();
const a = client.evaluate(first, 0), b = client.evaluate(first, 1);
assert.ok(sent[0].doc); assert.equal(sent[1].doc, null, 'no clona documento para cada cuadro');
mock.onmessage({ data: { id: sent[0].id, items: [] } }); await a;
mock.onerror(); await assert.rejects(b, /segundo plano/);
await assert.rejects(client.evaluate(first, 2), /disponible/); assert.equal(terminated, 1);
delete globalThis.Worker;
console.log('reliability ok: dirty, límites, cancelación, validación, regiones y fallback');

// Acortar duración y deshacer/rehacer no deja el reloj fuera del documento.
const timing = new Store(createDocument({ duration: 48 }));
timing.setTime(40); timing.commit({ ...timing.doc, duration: 12 });
assert.equal(timing.time, 12);
timing.undo(); timing.setTime(40); timing.redo(); assert.equal(timing.time, 12);
timing.setTime(NaN); assert.equal(timing.time, 12);
