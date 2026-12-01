// Evaluación de un cuadro: documento + tiempo → geometría lista para dibujar (en coordenadas del documento). Pura, sin DOM ni WebGL.
import { latticeDeform, mlsDeform } from './deform.js';
import { apply, identity, localDelta, multiply, parentChain } from './skeleton.js';
import { isHiddenByFolder, latProp, pinProp, trackValue } from './docModel.js';
import { evaluateNodeLayer } from './nodeEval.js';

// Valor final de una propiedad: pista (o reposo) + modificadores. Los `follow` leen a la fuente SIN sus propios modificadores (evita ciclos).
export function propValue(doc, layer, prop, t) {
  let value = trackValue(doc, layer, prop, t);
  for (const mod of layer.modifiers ?? []) {
    if (mod.enabled === false || mod.prop !== prop) continue;
    if (mod.type === 'wave') {
      value += mod.amp * Math.sin(2 * Math.PI * (mod.cycles * (t / Math.max(1, doc.duration)) + mod.phase));
    } else if (mod.type === 'follow' && mod.source) {
      const source = doc.layers.find((item) => item.id === mod.source);
      if (!source) continue;
      const now = trackValue(doc, source, mod.sourceProp, t - mod.delay);
      const rest = trackValue({ ...doc, loop: doc.loop }, { ...source, tracks: {} }, mod.sourceProp, t);
      value += mod.gain * (now - rest);
    }
  }
  return value;
}

const layerProps = (doc, layer, t) => ({
  tx: propValue(doc, layer, 'tx', t), ty: propValue(doc, layer, 'ty', t), rot: propValue(doc, layer, 'rot', t),
  sx: propValue(doc, layer, 'sx', t), sy: propValue(doc, layer, 'sy', t), op: propValue(doc, layer, 'op', t),
});

// Matriz de delta acumulada y opacidad acumulada de una capa (cadena de padres).
export function worldState(doc, layerId, t) {
  let m = identity();
  let opacity = 1;
  let visible = true;
  for (const layer of parentChain(doc.layers, layerId)) {
    const p = layerProps(doc, layer, t);
    m = multiply(m, localDelta(p, layer.pivot));
    opacity *= Math.max(0, Math.min(1, p.op));
    if (layer.visible === false || isHiddenByFolder(doc, layer)) visible = false;
  }
  return { matrix: m, opacity, visible };
}

// Matriz de los ancestros de una capa (sin la propia): pasa de «espacio del padre» a documento.
export function parentMatrix(doc, layerId, t) {
  const chain = parentChain(doc.layers, layerId).slice(0, -1);
  let m = identity();
  for (const layer of chain) m = multiply(m, localDelta(layerProps(doc, layer, t), layer.pivot));
  return m;
}

// Posiciones locales deformadas (sin la matriz de mundo): pines → jaula.
export function deformedLocal(doc, layer, t) {
  const rest = Float32Array.from(layer.mesh.vertices);
  let current = rest;
  if (layer.pins?.length) {
    const pins = layer.pins.map((pin) => ({ px: pin.x, py: pin.y, qx: propValue(doc, layer, pinProp(pin.id, 'x'), t), qy: propValue(doc, layer, pinProp(pin.id, 'y'), t) }));
    const moved = pins.some((p) => Math.abs(p.qx - p.px) > 1e-6 || Math.abs(p.qy - p.py) > 1e-6);
    if (moved) current = mlsDeform(rest, pins, { mode: layer.pinMode ?? 'rigid', alpha: layer.pinAlpha ?? 1 });
  }
  if (layer.lattice) {
    const count = (layer.lattice.cols + 1) * (layer.lattice.rows + 1);
    const offsets = new Float32Array(count * 2);
    let any = false;
    for (let i = 0; i < count; i += 1) {
      const dx = propValue(doc, layer, latProp(i, 'x'), t);
      const dy = propValue(doc, layer, latProp(i, 'y'), t);
      offsets[i * 2] = dx; offsets[i * 2 + 1] = dy;
      if (dx || dy) any = true;
    }
    if (any) current = latticeDeform(current, rest, layer.lattice, offsets);
  }
  return current;
}

const rng = (seed) => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
  return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
};
const mod = (a, n) => ((a % n) + n) % n;

// Partículas como función pura del tiempo y periódicas en la duración: el bucle es perfecto.
export function emitterQuads(doc, layer, t, world) {
  const e = layer.emitter;
  const asset = doc.assets[layer.assetId];
  const D = Math.max(1, doc.duration);
  const life = Math.min(Math.max(1, e.life), D);
  const [ox, oy] = apply(world.matrix, e.x, e.y);
  const positions = [];
  const uvs = [];
  const alphas = [];
  const indices = [];
  const half = asset ? [asset.width / 2, asset.height / 2] : [8, 8];
  for (let i = 0; i < e.count; i += 1) {
    const rand = rng(e.seed * 7919 + i * 104729);
    const phase = ((i + rand() * 0.5) / e.count) * D;
    const age = mod(t - phase, D);
    if (age >= life) continue;
    const u = age / life;
    const ang = ((e.angle + (rand() - 0.5) * e.spread) * Math.PI) / 180;
    const speed = e.speed * (1 + (rand() - 0.5) * 2 * e.speedVar);
    const spawnA = rand() * Math.PI * 2;
    const spawnR = Math.sqrt(rand()) * e.radius;
    const x = ox + Math.cos(spawnA) * spawnR + Math.cos(ang) * speed * age;
    const y = oy + Math.sin(spawnA) * spawnR + Math.sin(ang) * speed * age + 0.5 * e.gravity * age * age;
    const scale = e.size0 + (e.size1 - e.size0) * u;
    const spin = ((e.spin * age + rand() * 360) * Math.PI) / 180;
    const alpha = (e.op0 + (e.op1 - e.op0) * u) * Math.min(1, u / Math.max(1e-3, e.fadeIn)) * world.opacity;
    const base = positions.length / 2;
    const c = Math.cos(spin);
    const s = Math.sin(spin);
    [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]].forEach(([cx, cy, uu, vv]) => {
      const lx = cx * half[0] * scale;
      const ly = cy * half[1] * scale;
      positions.push(x + lx * c - ly * s, y + lx * s + ly * c);
      uvs.push(uu, vv);
      alphas.push(Math.max(0, Math.min(1, alpha)));
    });
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { positions: Float32Array.from(positions), uvs: Float32Array.from(uvs), alphas: Float32Array.from(alphas), indices: Uint32Array.from(indices) };
}

// Lista de dibujo del cuadro t (de abajo hacia arriba). Los nodos se evalúan en su propio tiempo (ver nodeEval.js);
// `depth` cuenta los niveles de nodos anidados.
export function evaluateFrame(doc, t, depth = 0) {
  const items = [];
  for (const layer of doc.layers) {
    if (layer.kind === 'null') continue;
    const world = worldState(doc, layer.id, t);
    if (!world.visible || world.opacity <= 0) continue;
    if (layer.kind === 'node') {
      items.push(...evaluateNodeLayer({ doc, layer, t, world, depth, evaluate: evaluateFrame, propValue }));
      continue;
    }
    const blend = layer.blend ?? 'normal';
    if (layer.kind === 'emitter') {
      const quads = emitterQuads(doc, layer, t, world);
      if (quads.indices.length) items.push({ layerId: layer.id, assetId: layer.assetId, blend, ...quads });
      continue;
    }
    if (!layer.mesh) continue;
    const local = deformedLocal(doc, layer, t);
    const positions = new Float32Array(local.length);
    for (let i = 0; i < local.length; i += 2) {
      const [x, y] = apply(world.matrix, local[i] + layer.x, local[i + 1] + layer.y);
      positions[i] = x; positions[i + 1] = y;
    }
    const uvs = new Float32Array(layer.mesh.vertices.length);
    for (let i = 0; i < uvs.length; i += 2) { uvs[i] = layer.mesh.vertices[i] / layer.w; uvs[i + 1] = layer.mesh.vertices[i + 1] / layer.h; }
    const alphas = new Float32Array(local.length / 2).fill(world.opacity);
    items.push({ layerId: layer.id, assetId: layer.assetId, blend, positions, uvs, alphas, indices: Uint32Array.from(layer.mesh.triangles) });
  }
  return items;
}
