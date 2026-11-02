// Selección con el ratón sobre lo dibujado (puro): qué capa hay bajo un punto del documento, y conversiones de arrastre.
import { apply, invert } from './skeleton.js';
import { parentMatrix, worldState } from './pose.js';

// Capa visible más arriba bajo (x, y): triángulo de la malla deformada + alfa de la textura en ese punto.
export function pickLayer(doc, items, x, y, alphaMin = 24) {
  for (let n = items.length - 1; n >= 0; n -= 1) {
    const item = items[n];
    const asset = doc.assets[item.assetId];
    if (!asset?.data) continue;
    const { positions, uvs, indices } = item;
    for (let k = 0; k < indices.length; k += 3) {
      const a = indices[k] * 2;
      const b = indices[k + 1] * 2;
      const c = indices[k + 2] * 2;
      const ax = positions[a], ay = positions[a + 1];
      const d = (positions[b] - ax) * (positions[c + 1] - ay) - (positions[c] - ax) * (positions[b + 1] - ay);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((x - ax) * (positions[c + 1] - ay) - (positions[c] - ax) * (y - ay)) / d;
      const v = ((positions[b] - ax) * (y - ay) - (x - ax) * (positions[b + 1] - ay)) / d;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const w = 1 - u - v;
      const tu = w * uvs[a] + u * uvs[b] + v * uvs[c];
      const tv = w * uvs[a + 1] + u * uvs[b + 1] + v * uvs[c + 1];
      const px = Math.min(asset.width - 1, Math.max(0, Math.floor(tu * asset.width)));
      const py = Math.min(asset.height - 1, Math.max(0, Math.floor(tv * asset.height)));
      if (asset.data[(py * asset.width + px) * 4 + 3] >= alphaMin) return item.layerId;
    }
  }
  return null;
}

// Un desplazamiento en pantalla (documento) → cambio de tx,ty de la capa (espacio del padre).
export function worldToLocalDelta(doc, layerId, t, dx, dy) {
  const m = parentMatrix(doc, layerId, t);
  const inv = invert([m[0], m[1], m[2], m[3], 0, 0]);
  return [inv[0] * dx + inv[2] * dy, inv[1] * dx + inv[3] * dy];
}

// Punto del documento → coordenadas locales (rest) de la capa, deshaciendo la pose de la jerarquía (sin deformación de malla).
export function documentToLocal(doc, layer, t, x, y) {
  const m = worldState(doc, layer.id, t).matrix;
  const [lx, ly] = apply(invert(m), x, y);
  return [lx - layer.x, ly - layer.y];
}

// Punto local (rest + desplazamiento) → documento.
export function localToDocument(doc, layer, t, lx, ly) {
  return apply(worldState(doc, layer.id, t).matrix, lx + layer.x, ly + layer.y);
}

// Pivote en pantalla (documento) en el cuadro t.
export const pivotInDocument = (doc, layer, t) => apply(worldState(doc, layer.id, t).matrix, layer.pivot[0], layer.pivot[1]);
