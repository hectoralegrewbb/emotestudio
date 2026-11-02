// Utilidades de píxeles RGBA (sin premultiplicar) para exportar: reducción por caja con supersampling, hoja de sprites. Sin DOM.

// Reduce por un factor entero promediando en espacio premultiplicado (bordes limpios, sin halos oscuros).
export function downscaleBox({ data, width, height }, factor) {
  if (factor <= 1) return { data, width, height };
  const w = Math.floor(width / factor);
  const h = Math.floor(height / factor);
  const out = new Uint8ClampedArray(w * h * 4);
  const n = factor * factor;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let r = 0; let g = 0; let b = 0; let a = 0;
      for (let dy = 0; dy < factor; dy += 1) {
        for (let dx = 0; dx < factor; dx += 1) {
          const i = ((y * factor + dy) * width + x * factor + dx) * 4;
          const al = data[i + 3];
          r += data[i] * al; g += data[i + 1] * al; b += data[i + 2] * al; a += al;
        }
      }
      const o = (y * w + x) * 4;
      if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; }
      out[o + 3] = a / n;
    }
  }
  return { data: out, width: w, height: h };
}

// RGBA premultiplicado → sin premultiplicar (in situ) y volteo vertical (readPixels de WebGL llega al revés).
export function unpremultiplyFlip(premult, width, height) {
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const src = (height - 1 - y) * width * 4;
    const dst = y * width * 4;
    for (let x = 0; x < width; x += 1) {
      const a = premult[src + x * 4 + 3];
      const k = a > 0 ? 255 / a : 0;
      out[dst + x * 4] = premult[src + x * 4] * k;
      out[dst + x * 4 + 1] = premult[src + x * 4 + 1] * k;
      out[dst + x * 4 + 2] = premult[src + x * 4 + 2] * k;
      out[dst + x * 4 + 3] = a;
    }
  }
  return out;
}

// Hoja de sprites en grilla: devuelve { data, width, height, columns, rows }.
export function spriteSheet(frames, columns = 0) {
  const { width, height } = frames[0];
  const cols = columns > 0 ? Math.min(columns, frames.length) : Math.ceil(Math.sqrt(frames.length));
  const rows = Math.ceil(frames.length / cols);
  const data = new Uint8ClampedArray(cols * width * rows * height * 4);
  frames.forEach((frame, n) => {
    const ox = (n % cols) * width;
    const oy = Math.floor(n / cols) * height;
    for (let y = 0; y < height; y += 1) data.set(frame.data.subarray(y * width * 4, (y + 1) * width * 4), ((oy + y) * cols * width + ox) * 4);
  });
  return { data, width: cols * width, height: rows * height, columns: cols, rows };
}
