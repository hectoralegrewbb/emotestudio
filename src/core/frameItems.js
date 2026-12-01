// Lista de dibujo de un cuadro. Dos clases de elemento:
//  · hoja:  { layerId, assetId, positions, uvs, alphas, indices, blend }
//  · grupo: { group: true, layerId, blend, opacity, fx: [{ type, color, params }], items: [...] }  (un nodo con efectos o mezcla propia)
// Utilidades puras para recorrer, transformar y transferir esa lista (los grupos pueden anidarse).
import { apply } from './skeleton.js';

export const isGroup = (item) => item?.group === true;

// Todas las hojas, en orden de dibujo.
export function flattenItems(items, out = []) {
  for (const item of items) {
    if (isGroup(item)) flattenItems(item.items, out);
    else out.push(item);
  }
  return out;
}

// Copia con cada hoja reemplazada por mapLeaf(hoja); los grupos conservan su estructura.
export function mapLeaves(items, mapLeaf) {
  return items.map((item) => (isGroup(item) ? { ...item, items: mapLeaves(item.items, mapLeaf) } : mapLeaf(item)));
}

// Fantasma translúcido (onion skin, contexto): multiplica la opacidad de todo el elemento.
export function ghostItems(items, factor) {
  return items.map((item) => {
    if (isGroup(item)) return { ...item, opacity: item.opacity * factor, items: item.items };
    return { ...item, alphas: Float32Array.from(item.alphas, (value) => value * factor) };
  });
}

// Lleva elementos del espacio de un nodo al de su instancia: aplica la matriz, multiplica la opacidad y
// reasigna `layerId` a la instancia (en el ámbito que contiene al nodo, la instancia es lo que se elige).
export function transformItems(items, matrix, alphaFactor, ownerId) {
  return items.map((item) => {
    if (isGroup(item)) return { ...item, layerId: ownerId, opacity: item.opacity * alphaFactor, items: transformItems(item.items, matrix, 1, ownerId) };
    const positions = new Float32Array(item.positions.length);
    for (let i = 0; i < positions.length; i += 2) {
      const [x, y] = apply(matrix, item.positions[i], item.positions[i + 1]);
      positions[i] = x; positions[i + 1] = y;
    }
    const alphas = alphaFactor === 1 ? item.alphas : Float32Array.from(item.alphas, (value) => value * alphaFactor);
    return { ...item, layerId: ownerId, positions, alphas };
  });
}

// Buffers transferibles al worker, sin repetir (un ArrayBuffer duplicado en la lista de transferencia lanza error).
export function collectTransfers(items, seen = new Set()) {
  for (const item of items) {
    if (isGroup(item)) { collectTransfers(item.items, seen); continue; }
    for (const key of ['positions', 'uvs', 'alphas', 'indices']) if (item[key]?.buffer) seen.add(item[key].buffer);
  }
  return [...seen];
}

// Rectángulo que ocupan las hojas de una capa (o de todas): { x0, y0, x1, y1 } o null.
export function itemsBounds(items, layerId = null) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const item of flattenItems(items)) {
    if (layerId !== null && item.layerId !== layerId) continue;
    for (let i = 0; i < item.positions.length; i += 2) {
      x0 = Math.min(x0, item.positions[i]); x1 = Math.max(x1, item.positions[i]);
      y0 = Math.min(y0, item.positions[i + 1]); y1 = Math.max(y1, item.positions[i + 1]);
    }
  }
  return Number.isFinite(x0) ? { x0, y0, x1, y1 } : null;
}
