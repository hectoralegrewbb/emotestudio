import assert from 'node:assert/strict';
import { generateMesh, meshBounds, pickTriangle } from '../src/core/mesh.js';

// imagen 100×80 con un disco opaco de radio 20 en (50, 40)
const w = 100;
const h = 80;
const data = new Uint8ClampedArray(w * h * 4);
for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (Math.hypot(x - 50, y - 40) <= 20) data[(y * w + x) * 4 + 3] = 255;
const image = { data, width: w, height: h };

const mesh = generateMesh(image, { cell: 10 });
assert.ok(mesh.triangles.length > 0 && mesh.triangles.length % 3 === 0);
const box = meshBounds(mesh.vertices);
assert.ok(box.x0 <= 30 && box.x1 >= 70 && box.y0 <= 20 && box.y1 >= 60, `cubre el disco ${JSON.stringify(box)}`);
assert.ok(box.w <= 60 && box.h <= 60, 'no cubre toda la imagen: solo lo opaco con margen');
// todos los píxeles opacos caen en algún triángulo
let missed = 0;
for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (data[(y * w + x) * 4 + 3] && pickTriangle(mesh, x + 0.5, y + 0.5) < 0) missed += 1;
assert.equal(missed, 0, 'la malla cubre todo lo visible');
assert.equal(pickTriangle(mesh, 2, 2), -1, 'fuera de la malla');
// índices válidos y vértices sin huérfanos
const used = new Set(mesh.triangles);
assert.equal(used.size, mesh.vertices.length / 2, 'sin vértices sin usar');
assert.ok(Math.max(...mesh.triangles) < mesh.vertices.length / 2);
// celda más chica = más vértices
assert.ok(generateMesh(image, { cell: 5 }).vertices.length > mesh.vertices.length);
// capa vacía → rectángulo
const empty = generateMesh({ data: new Uint8ClampedArray(40 * 4), width: 10, height: 4 }, { cell: 8 });
assert.deepEqual(empty.vertices, [0, 0, 10, 0, 10, 4, 0, 4]);
console.log('mesh ok');
