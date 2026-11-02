// Tests de segmentación: blobs separados, tolerancia, extracción.
import assert from 'node:assert/strict';
import { floodFill, extractRegion, separateRegions } from '../src/core/segment.js';

function makeImage(w, h, draw) {
  const data = new Uint8ClampedArray(w * h * 4);
  draw(data, w, h);
  return data;
}

// Dos cuadrados rojos separados
const w = 40, h = 30;
const data = makeImage(w, h, (d) => {
  for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) {
    const i = (y * w + x) * 4; d[i] = 255; d[i+3] = 255;
  }
  for (let y = 18; y < 26; y++) for (let x = 22; x < 32; x++) {
    const i = (y * w + x) * 4; d[i] = 200; d[i+1] = 20; d[i+3] = 255;
  }
});

const r1 = floodFill(data, w, h, 8, 8, 10);
assert.ok(r1 && r1.count > 50, 'flood del primer cuadrado');
const r2 = floodFill(data, w, h, 25, 20, 10);
assert.ok(r2 && r2.count > 40, 'flood del segundo');
assert.notEqual(r1.count, r2.count, 'son regiones distintas');

const regions = separateRegions(data, w, h, 15, 20);
assert.equal(regions.length, 2, 'dos regiones separadas');
assert.ok(regions[0].count > regions[1].count, 'ordenadas por tamaño');

const extracted = extractRegion(data, w, h, regions[0]);
assert.ok(extracted.width > 5 && extracted.height > 5, 'extracción con tamaño');
assert.ok(extracted.data.some((v, i) => i % 4 === 3 && v > 0), 'tiene píxeles opacos');

// Tolerancia alta une colores cercanos
const close = makeImage(20, 10, (d) => {
  for (let x = 2; x < 8; x++) { const i = (5 * 20 + x) * 4; d[i] = 100; d[i+3] = 255; }
  for (let x = 9; x < 15; x++) { const i = (5 * 20 + x) * 4; d[i] = 110; d[i+3] = 255; }
});
const low = separateRegions(close, 20, 10, 5, 4);
const high = separateRegions(close, 20, 10, 40, 4);
assert.ok(high.length <= low.length, 'tolerancia alta une o mantiene');

console.log('segment ok');
