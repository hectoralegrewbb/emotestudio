// Transformaciones 2D afines [a, b, c, d, e, f] (x' = a·x + c·y + e, y' = b·x + d·y + f) y jerarquía padre-hijo. Sin DOM.
// Convención: la pose de reposo es la identidad. Cada capa guarda su pivote en coordenadas del documento y su animación
// es un «delta» (traslación, rotación, escala) alrededor de ese pivote; el delta total de un hijo es padre ∘ hijo.

export const identity = () => [1, 0, 0, 1, 0, 0];
export const multiply = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
]; // m ∘ n: primero n, después m
export const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export function invert(m) {
  const det = m[0] * m[3] - m[1] * m[2];
  if (Math.abs(det) < 1e-12) return identity();
  const a = m[3] / det;
  const b = -m[1] / det;
  const c = -m[2] / det;
  const d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}

// Delta local: escala y rota alrededor del pivote, luego traslada (tx, ty).
export function localDelta({ tx = 0, ty = 0, rot = 0, sx = 1, sy = 1 }, pivot) {
  const r = (rot * Math.PI) / 180;
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const [px, py] = pivot;
  const a = cos * sx;
  const b = sin * sx;
  const c = -sin * sy;
  const d = cos * sy;
  return [a, b, c, d, px - (a * px + c * py) + tx, py - (b * px + d * py) + ty];
}

// Ciclos o padres inexistentes se cortan: el padre inválido se ignora.
export function parentChain(layers, id) {
  const byId = new Map(layers.map((layer) => [layer.id, layer]));
  const chain = [];
  const seen = new Set();
  let current = byId.get(id);
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current);
    current = current.parent ? byId.get(current.parent) : null;
  }
  return chain;
}

// ¿Se puede poner `parentId` como padre de `id` sin crear un ciclo?
export const canParent = (layers, id, parentId) => !parentId || (id !== parentId && !parentChain(layers, parentId).some((layer) => layer.id === id));
