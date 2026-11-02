// Segmentación por color y conectividad. Pura, sin DOM. Para varita mágica y separación automática de regiones.
// Tolerancia 0–100. Distancia simple en RGB (suma de absolutos). Alpha bajo se ignora.

const ALPHA_MIN = 16;

function colorDist(data, i, r, g, b) {
  const o = i * 4;
  return Math.abs(data[o] - r) + Math.abs(data[o + 1] - g) + Math.abs(data[o + 2] - b);
}

// Flood fill desde (sx, sy). Devuelve { mask: Uint8Array, bounds, count } o null.
export function floodFill(data, width, height, sx, sy, tolerance = 20) {
  const idx = sy * width + sx;
  if (idx < 0 || idx >= width * height) return null;
  const o = idx * 4;
  if (data[o + 3] < ALPHA_MIN) return null;
  const tr = data[o], tg = data[o + 1], tb = data[o + 2];
  const maxDist = (tolerance / 100) * 255 * 3;
  const visited = new Uint8Array(width * height);
  const mask = new Uint8Array(width * height);
  const stack = [idx];
  visited[idx] = 1;
  let count = 0;
  let minX = sx, maxX = sx, minY = sy, maxY = sy;
  while (stack.length) {
    const i = stack.pop();
    const x = i % width;
    const y = (i / width) | 0;
    if (colorDist(data, i, tr, tg, tb) > maxDist) continue;
    mask[i] = 1;
    count++;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    const neigh = [i - 1, i + 1, i - width, i + width];
    for (const n of neigh) {
      if (n < 0 || n >= width * height || visited[n]) continue;
      const nx = n % width;
      if (Math.abs(nx - x) > 1) continue; // no wrap
      if (data[n * 4 + 3] < ALPHA_MIN) continue;
      visited[n] = 1;
      stack.push(n);
    }
  }
  if (count < 1) return null;
  return { mask, bounds: { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }, count };
}

// Extrae un asset recortado a partir de una máscara (solo la región, transparente afuera).
export function extractRegion(data, width, height, region) {
  const { bounds, mask } = region;
  const { x, y, w, h } = bounds;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let yy = 0; yy < h; yy++) {
    for (let xx = 0; xx < w; xx++) {
      const si = (y + yy) * width + (x + xx);
      if (!mask[si]) continue;
      const so = (yy * w + xx) * 4;
      const src = si * 4;
      out[so] = data[src]; out[so + 1] = data[src + 1]; out[so + 2] = data[src + 2]; out[so + 3] = data[src + 3];
    }
  }
  return { data: out, width: w, height: h, offsetX: x, offsetY: y };
}

// Separa todas las regiones conectadas (por color similar al primer píxel de cada blob).
// Devuelve array de regions ordenadas por tamaño.
export function separateRegions(data, width, height, tolerance = 25, minSize = 32) {
  const visited = new Uint8Array(width * height);
  const regions = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (visited[i] || data[i * 4 + 3] < ALPHA_MIN) continue;
      const reg = floodFill(data, width, height, x, y, tolerance);
      if (!reg || reg.count < minSize) {
        // marcar visitados aunque sea chico para no reintentar
        for (let k = 0; k < reg?.mask.length; k++) if (reg.mask[k]) visited[k] = 1;
        continue;
      }
      for (let k = 0; k < reg.mask.length; k++) if (reg.mask[k]) visited[k] = 1;
      regions.push(reg);
    }
  }
  regions.sort((a, b) => b.count - a.count);
  return regions;
}
