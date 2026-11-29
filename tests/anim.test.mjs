import assert from 'node:assert/strict';
import { applyEasing, cubicBezier, hasKeyAt, moveKey, removeKey, sampleTrack, setKey, setKeyEasing } from '../src/core/anim.js';

const close = (a, b, tol = 1e-6, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);

// bézier: extremos y simetría
close(cubicBezier(0.25, 0.1, 0.25, 1, 0), 0);
close(cubicBezier(0.25, 0.1, 0.25, 1, 1), 1);
close(cubicBezier(0.42, 0, 0.58, 1, 0.5), 0.5, 1e-5, 'easeInOut simétrica');
close(applyEasing('linear', 0.3), 0.3, 1e-6, 'lineal');
assert.ok(applyEasing('overshoot', 0.6) > 1, 'overshoot pasa de 1');
assert.equal(applyEasing('hold', 0.99), 0);

// interpolación lineal y fuera de rango (sin loop)
let keys = [];
keys = setKey(keys, 0, 0, 'linear');
keys = setKey(keys, 10, 100, 'linear');
close(sampleTrack(keys, 5), 50);
close(sampleTrack(keys, -3), 0);
close(sampleTrack(keys, 30), 100);
assert.equal(sampleTrack([], 3), null);
assert.equal(sampleTrack([{ t: 4, v: 7, e: 'linear' }], 99), 7);

// orden y reemplazo
keys = setKey(keys, 5, 20, 'linear');
assert.deepEqual(keys.map((k) => k.t), [0, 5, 10]);
keys = setKey(keys, 5, 80); // mismo t: reemplaza y conserva el easing
assert.equal(keys.length, 3);
assert.equal(keys[1].v, 80);
assert.equal(keys[1].e, 'linear');
assert.ok(hasKeyAt(keys, 5));
keys = moveKey(keys, 5, 2);
assert.deepEqual(keys.map((k) => k.t), [0, 2, 10]);
keys = removeKey(keys, 2);
assert.equal(keys.length, 2);
keys = setKeyEasing(keys, 0, 'hold');
assert.equal(sampleTrack(keys, 9.9), 0, 'hold mantiene el valor');

// bucle perfecto: valor en t=0 y t=duración coinciden y el tramo de cierre interpola último → primero
const D = 24;
const loopKeys = [{ t: 0, v: 0, e: 'linear' }, { t: 12, v: 10, e: 'linear' }];
close(sampleTrack(loopKeys, 0, { loop: true, duration: D }), 0);
close(sampleTrack(loopKeys, D, { loop: true, duration: D }), 0, 1e-9, 'cierre en t = D');
close(sampleTrack(loopKeys, 18, { loop: true, duration: D }), 5, 1e-9, 'vuelta a mitad');
close(sampleTrack(loopKeys, 30, { loop: true, duration: D }), sampleTrack(loopKeys, 6, { loop: true, duration: D }), 1e-9, 'periódico');
// primer key no está en 0: el tramo previo viene del último key del ciclo anterior
const shifted = [{ t: 4, v: 0, e: 'linear' }, { t: 16, v: 12, e: 'linear' }];
close(sampleTrack(shifted, 22, { loop: true, duration: D }), 6, 1e-9);
close(sampleTrack(shifted, 2, { loop: true, duration: D }), 2, 1e-9);
console.log('anim ok');

// Escalón debe cambiar EN el cuadro clave (también primero/último del loop).
const held = [{ t: 0, v: 0, e: 'hold' }, { t: 8, v: 1, e: 'hold' }, { t: 16, v: 2, e: 'hold' }];
for (const loop of [false, true]) {
  const options = { loop, duration: 24 };
  for (const [time, value] of [[0, 0], [7.999, 0], [8, 1], [15.999, 1], [16, 2], [23.999, 2]]) assert.equal(sampleTrack(held, time, options), value);
}
assert.equal(sampleTrack(held, 24, { loop: true, duration: 24 }), 0);
assert.equal(sampleTrack(held, -24, { loop: true, duration: 24 }), 0);
const shiftedHold = [{ t: 4, v: 3, e: 'hold' }, { t: 16, v: 9, e: 'hold' }];
assert.equal(sampleTrack(shiftedHold, 0, { loop: true, duration: 24 }), 9);
assert.equal(sampleTrack(shiftedHold, 4, { loop: true, duration: 24 }), 3);
assert.equal(sampleTrack(shiftedHold, 16, { loop: true, duration: 24 }), 9);
