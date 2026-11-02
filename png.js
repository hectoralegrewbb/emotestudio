// PNG / APNG sin canvas: se puede probar en Node y garantiza el canal alfa exacto (RGBA 8 bits, sin premultiplicar). Sin DOM.
import { unzlibSync, zlibSync } from '../../vendor/fflate.js';

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
export function crc32(bytes, start = 0, end = bytes.length) {
  let c = 0xFFFFFFFF;
  for (let i = start; i < end; i += 1) c = crcTable[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

const u32 = (value) => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
const ascii = (text) => [...text].map((ch) => ch.charCodeAt(0));
export function chunk(type, data) {
  const out = new Uint8Array(12 + data.length);
  out.set(u32(data.length), 0);
  out.set(ascii(type), 4);
  out.set(data, 8);
  out.set(u32(crc32(out, 4, 8 + data.length)), 8 + data.length);
  return out;
}
const concat = (parts) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  parts.forEach((part) => { out.set(part, at); at += part.length; });
  return out;
};
const signature = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

// Datos comprimidos (zlib) de una imagen RGBA con filtro «Sub» por fila.
export function pngIdat(rgba, width, height) {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const row = y * (stride + 1);
    raw[row] = 1;
    for (let i = 0; i < stride; i += 1) {
      const left = i >= 4 ? rgba[y * stride + i - 4] : 0;
      raw[row + 1 + i] = (rgba[y * stride + i] - left) & 255;
    }
  }
  return zlibSync(raw, { level: 6 });
}

const header = (width, height) => chunk('IHDR', Uint8Array.from([...u32(width), ...u32(height), 8, 6, 0, 0, 0]));

export function encodePng(rgba, width, height) {
  return concat([signature, header(width, height), chunk('IDAT', pngIdat(rgba, width, height)), chunk('IEND', new Uint8Array(0))]);
}

// APNG: frames = [{ data: RGBA, width, height }] del mismo tamaño. loops 0 = infinito.
export function encodeApng(frames, { fps = 24, loops = 0 } = {}) {
  const { width, height } = frames[0];
  const delayNum = 100; // fracción exacta 100 / (fps·100) s: 24 fps = 41,667 ms sin redondear
  const delayDen = Math.max(1, Math.round(fps * 100));
  const parts = [signature, header(width, height), chunk('acTL', Uint8Array.from([...u32(frames.length), ...u32(loops)]))];
  let seq = 0;
  frames.forEach((frame, index) => {
    const fctl = Uint8Array.from([...u32(seq), ...u32(width), ...u32(height), ...u32(0), ...u32(0), (delayNum >> 8) & 255, delayNum & 255, (delayDen >> 8) & 255, delayDen & 255, 0, 0]);
    seq += 1;
    parts.push(chunk('fcTL', fctl));
    const idat = pngIdat(frame.data, width, height);
    if (index === 0) parts.push(chunk('IDAT', idat));
    else {
      parts.push(chunk('fdAT', concat([Uint8Array.from(u32(seq)), idat])));
      seq += 1;
    }
  });
  parts.push(chunk('IEND', new Uint8Array(0)));
  return concat(parts);
}

// Decodificador mínimo (8 bits, RGB/RGBA, sin entrelazado): sirve para verificar lo que exportamos.
export function decodePng(bytes) {
  let at = 8;
  let width = 0;
  let height = 0;
  let colorType = 6;
  const idat = [];
  while (at < bytes.length) {
    const length = ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
    const type = String.fromCharCode(...bytes.slice(at + 4, at + 8));
    const body = bytes.slice(at + 8, at + 8 + length);
    if (type === 'IHDR') { width = ((body[0] << 24) | (body[1] << 16) | (body[2] << 8) | body[3]) >>> 0; height = ((body[4] << 24) | (body[5] << 16) | (body[6] << 8) | body[7]) >>> 0; colorType = body[9]; }
    if (type === 'IDAT') idat.push(body);
    at += 12 + length;
  }
  const channels = colorType === 6 ? 4 : 3;
  const raw = unzlibSync(concat(idat));
  const stride = width * channels;
  const out = new Uint8ClampedArray(width * height * 4);
  const prev = new Uint8Array(stride);
  const cur = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i += 1) {
      const x = raw[y * (stride + 1) + 1 + i];
      const a = i >= channels ? cur[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let value = x;
      if (filter === 1) value = x + a;
      else if (filter === 2) value = x + b;
      else if (filter === 3) value = x + ((a + b) >> 1);
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        value = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
      }
      cur[i] = value & 255;
    }
    for (let x = 0; x < width; x += 1) {
      out[(y * width + x) * 4] = cur[x * channels];
      out[(y * width + x) * 4 + 1] = cur[x * channels + 1];
      out[(y * width + x) * 4 + 2] = cur[x * channels + 2];
      out[(y * width + x) * 4 + 3] = channels === 4 ? cur[x * channels + 3] : 255;
    }
    prev.set(cur);
  }
  return { data: out, width, height };
}

// Lista de chunks de un PNG/APNG (para pruebas y diagnóstico).
export function listChunks(bytes) {
  const out = [];
  let at = 8;
  while (at < bytes.length) {
    const length = ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
    const type = String.fromCharCode(...bytes.slice(at + 4, at + 8));
    const storedCrc = ((bytes[at + 8 + length] << 24) | (bytes[at + 9 + length] << 16) | (bytes[at + 10 + length] << 8) | bytes[at + 11 + length]) >>> 0;
    out.push({ type, length, crcOk: crc32(bytes, at + 4, at + 8 + length) === storedCrc, data: bytes.slice(at + 8, at + 8 + length) });
    at += 12 + length;
  }
  return out;
}
