// Segmentación por color y conectividad. Sin DOM. Las regiones nunca comparten píxeles.
const ALPHA_MIN = 16;
const colorDist = (data, i, r, g, b) => Math.abs(data[i * 4] - r) + Math.abs(data[i * 4 + 1] - g) + Math.abs(data[i * 4 + 2] - b);

function validImage(data, width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width * height > 16777216 || data.length !== width * height * 4) throw new Error('Imagen inválida o demasiado grande para separar (máximo 16 megapíxeles).');
}

// Marcas reutilizadas entre regiones: evita reservar y barrer dos máscaras por cada píxel suelto.
function collect(data, width, height, start, tolerance, claimed, tested, stamp) {
  const pixels = [];
  const stack = [start];
  tested[start] = stamp;
  const o = start * 4;
  const limit = Math.max(0, Math.min(100, tolerance)) / 100 * 765;
  let x0 = width, y0 = height, x1 = 0, y1 = 0;
  while (stack.length) {
    const i = stack.pop();
    if (claimed[i] || data[i * 4 + 3] < ALPHA_MIN || colorDist(data, i, data[o], data[o + 1], data[o + 2]) > limit) continue;
    claimed[i] = 1;
    pixels.push(i);
    const x = i % width, y = Math.floor(i / width);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    for (const n of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
      if (n < 0 || n >= claimed.length || claimed[n] || tested[n] === stamp) continue;
      tested[n] = stamp; stack.push(n);
    }
  }
  return { pixels, bounds: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }, count: pixels.length };
}
const materialize = (region, size) => {
  const mask = new Uint8Array(size);
  for (const i of region.pixels) mask[i] = 1;
  return { mask, bounds: region.bounds, count: region.count };
};

export function floodFill(data, width, height, sx, sy, tolerance = 20) {
  validImage(data, width, height);
  if (!Number.isInteger(sx) || !Number.isInteger(sy) || sx < 0 || sy < 0 || sx >= width || sy >= height) return null;
  if (!Number.isFinite(tolerance)) throw new Error('Tolerancia inválida');
  if (data[(sy * width + sx) * 4 + 3] < ALPHA_MIN) return null;
  const size = width * height;
  const region = collect(data, width, height, sy * width + sx, tolerance, new Uint8Array(size), new Uint32Array(size), 1);
  return region.count ? materialize(region, size) : null;
}

export function extractRegion(data, width, height, region) {
  const { bounds: { x, y, w, h }, mask } = region;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) {
    const si = (y + yy) * width + x + xx;
    if (mask[si]) out.set(data.subarray(si * 4, si * 4 + 4), (yy * w + xx) * 4);
  }
  return { data: out, width: w, height: h, offsetX: x, offsetY: y };
}

export function separateRegions(data, width, height, tolerance = 25, minSize = 32) {
  validImage(data, width, height);
  if (!Number.isFinite(tolerance) || !Number.isFinite(minSize)) throw new Error('Parámetros de separación inválidos');
  const size = width * height;
  const claimed = new Uint8Array(size), tested = new Uint32Array(size);
  const regions = [];
  let stamp = 0;
  for (let i = 0; i < size; i++) {
    if (claimed[i] || data[i * 4 + 3] < ALPHA_MIN) continue;
    const region = collect(data, width, height, i, tolerance, claimed, tested, ++stamp);
    if (region.count >= minSize) regions.push(region);
  }
  // Como máximo 16 partes editables; el importador conserva todos los demás píxeles.
  return regions.sort((a, b) => b.count - a.count).slice(0, 16).map((r) => materialize(r, size));
}
