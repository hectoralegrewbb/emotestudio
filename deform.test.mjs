import assert from 'node:assert/strict';
import { latticeDeform, latticeNodeCount, latticeNodePosition, makeLattice, mlsDeform } from '../src/core/deform.js';

const close = (a, b, tol = 1e-4, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
const grid = [];
for (let y = 0; y <= 100; y += 25) for (let x = 0; x <= 100; x += 25) grid.push(x, y);

// q = p → identidad (ambos modos)
const pinsRest = [{ px: 10, py: 10, qx: 10, qy: 10 }, { px: 90, py: 20, qx: 90, qy: 20 }, { px: 50, py: 90, qx: 50, qy: 90 }];
for (const mode of ['rigid', 'similarity']) {
  const out = mlsDeform(grid, pinsRest, { mode });
  grid.forEach((v, i) => close(out[i], v, 1e-3, `identidad ${mode}`));
}
// un solo pin = traslación
{
  const out = mlsDeform(grid, [{ px: 0, py: 0, qx: 5, qy: -3 }]);
  for (let i = 0; i < grid.length; i += 2) { close(out[i], grid[i] + 5); close(out[i + 1], grid[i + 1] - 3); }
}
// el vértice sobre un pin llega exactamente a su destino
{
  const out = mlsDeform([10, 10], [{ px: 10, py: 10, qx: 33, qy: 44 }, { px: 80, py: 80, qx: 80, qy: 80 }]);
  close(out[0], 33); close(out[1], 44);
}
// rotación rígida de 90° alrededor de (40, 60): los modos rígido y similitud la reproducen exacta en toda la malla
{
  const rotate = (x, y) => { const dx = x - 40; const dy = y - 60; return [40 - dy, 60 + dx]; };
  const pins = [[0, 0], [100, 10], [30, 100], [70, 70]].map(([x, y]) => { const [qx, qy] = rotate(x, y); return { px: x, py: y, qx, qy }; });
  for (const mode of ['rigid', 'similarity']) {
    const out = mlsDeform(grid, pins, { mode });
    for (let i = 0; i < grid.length; i += 2) {
      const [ex, ey] = rotate(grid[i], grid[i + 1]);
      close(out[i], ex, 1e-2, `rot x ${mode}`); close(out[i + 1], ey, 1e-2, `rot y ${mode}`);
    }
  }
}
// escala uniforme x2 respecto de (50,50): similitud la reproduce, el modo rígido conserva el tamaño
{
  const pins = [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => ({ px: x, py: y, qx: 50 + (x - 50) * 2, qy: 50 + (y - 50) * 2 }));
  const sim = mlsDeform([25, 25], pins, { mode: 'similarity' });
  close(sim[0], 0, 1e-2); close(sim[1], 0, 1e-2);
}
// arrastrar un pin mueve más lo que está cerca (peso inverso a la distancia) y las anclas quedan quietas
{
  const pins = [{ px: 0, py: 0, qx: 0, qy: 0 }, { px: 100, py: 0, qx: 100, qy: 0 }, { px: 50, py: 100, qx: 50, qy: 100 }, { px: 50, py: 20, qx: 50, qy: 0 }];
  const out = mlsDeform([50, 30, 50, 90, 0, 0], pins);
  assert.ok(Math.abs(out[1] - 30) > Math.abs(out[3] - 90), 'cerca del pin arrastrado se mueve más');
  close(out[4], 0); close(out[5], 0);
}

// ---- jaula ----
const lat = makeLattice({ x0: 0, y0: 0, w: 100, h: 100 }, 4, 4);
assert.equal(latticeNodeCount(lat), 25);
assert.deepEqual(latticeNodePosition(lat, 6), [25, 25]);
const zero = new Float32Array(50);
{
  const out = latticeDeform(grid, grid, lat, zero);
  grid.forEach((v, i) => close(out[i], v, 1e-6, 'jaula sin offsets'));
}
// mover un nodo desplaza exactamente ese nodo y deja lejos los demás
{
  const off = new Float32Array(50);
  off[12 * 2] = 10; off[12 * 2 + 1] = -4; // nodo central (50,50)
  const out = latticeDeform([50, 50, 0, 0, 100, 100, 25, 50], [50, 50, 0, 0, 100, 100, 25, 50], lat, off);
  close(out[0], 60); close(out[1], 46);
  close(out[2], 0); close(out[3], 0);
  close(out[4], 100); close(out[5], 100);
  assert.ok(Math.abs(out[6] - 25) < 5, 'el vecino se mueve menos');
}
// desplazamiento constante en todos los nodos = traslación
{
  const off = new Float32Array(50);
  for (let i = 0; i < 25; i += 1) { off[i * 2] = 3; off[i * 2 + 1] = 7; }
  const out = latticeDeform([13, 77, 61, 5], [13, 77, 61, 5], lat, off);
  close(out[0], 16); close(out[1], 84); close(out[2], 64); close(out[3], 12);
}
// puntos fuera de la jaula usan el borde (sin NaN)
{
  const out = latticeDeform([-50, 200], [-50, 200], lat, zero);
  assert.ok(Number.isFinite(out[0]) && Number.isFinite(out[1]));
}
console.log('deform ok');
