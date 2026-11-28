// Exportación de la animación: renderiza los cuadros con una función inyectada (WebGL en el navegador, simulada en pruebas)
// y los codifica en GIF / APNG / PNG / secuencia ZIP / hoja de sprites. Sin DOM.
import { zipSync } from '../../vendor/fflate.js';
import { encodeApng, encodePng } from './png.js';
import { encodeGif } from './gif.js';
import { downscaleBox, spriteSheet } from './pixels.js';

export const formats = {
  gif: { label: 'GIF animado (transparencia de 1 bit)', ext: 'gif', mime: 'image/gif' },
  apng: { label: 'APNG (PNG animado, transparencia completa)', ext: 'png', mime: 'image/apng' },
  png: { label: 'PNG transparente (cuadro actual)', ext: 'png', mime: 'image/png' },
  webp: { label: 'WebP (cuadro actual)', ext: 'webp', mime: 'image/webp' },
  zip: { label: 'Secuencia PNG transparente (.zip)', ext: 'zip', mime: 'application/zip' },
  sheet: { label: 'Hoja de sprites PNG', ext: 'png', mime: 'image/png' },
};

// Límite explícito y compartido con el diálogo; evita bloquear el navegador por memoria.
export const exportLimits = { memory: 192 * 1024 * 1024, frames: 600, dimension: 8192 };
const integer = (v, min, max, label) => {
  if (!Number.isInteger(v) || v < min || v > max) throw new Error(`${label}: usá un entero entre ${min} y ${max}.`);
};
export const frameTimes = (doc, { start = 0, end = doc.duration - 1, step = 1 } = {}) => {
  integer(doc.duration, 1, 36000, 'Duración');
  integer(start, 0, doc.duration - 1, 'Cuadro inicial');
  integer(end, start, doc.duration - 1, 'Cuadro final');
  integer(step, 1, doc.duration, 'Paso');
  const count = Math.floor((end - start) / step) + 1;
  if (count > exportLimits.frames) throw new Error('Demasiados cuadros: reducí el rango a 600 o menos.');
  return Array.from({ length: count }, (_, i) => start + i * step);
};

export function exportPlan(doc, options = {}) {
  const { format = 'gif', size = 112, supersample = 2, currentFrame = 0, columns = 0, fps = doc.fps } = options;
  integer(doc.duration, 1, 36000, 'Duración');
  if (!Object.hasOwn(formats, format)) throw new Error('Formato desconocido');
  integer(size, 8, 2048, 'Tamaño'); integer(supersample, 1, 4, 'Suavizado');
  integer(columns, 0, 600, 'Columnas');
  if (!Number.isFinite(fps) || fps <= 0 || fps > 120) throw new Error('FPS inválidos');
  if (!(doc.width > 0 && doc.height > 0 && Number.isFinite(doc.width + doc.height))) throw new Error('Dimensiones del documento inválidas');
  const still = format === 'png' || format === 'webp';
  integer(currentFrame, 0, doc.duration, 'Cuadro actual');
  const times = still ? [Math.min(currentFrame, doc.duration - 1)] : frameTimes(doc, options);
  const width = size, height = Math.max(1, Math.round(size * doc.height / doc.width));
  const cols = columns || Math.ceil(Math.sqrt(times.length));
  const sheetWidth = cols * width, sheetHeight = Math.ceil(times.length / cols) * height;
  const memory = width * height * 4 * (times.length * 3 + supersample ** 2 * 4) + (format === 'sheet' ? sheetWidth * sheetHeight * 8 : 0);
  if (width * supersample > exportLimits.dimension || height * supersample > exportLimits.dimension || (format === 'sheet' && Math.max(sheetWidth, sheetHeight) > exportLimits.dimension) || memory > exportLimits.memory) throw new Error('La exportación supera el presupuesto de memoria. Reducí tamaño, suavizado, columnas o rango de cuadros.');
  return { times, width, height, memory };
}
const checkAbort = (signal) => { if (signal?.aborted) throw new DOMException('Exportación cancelada', 'AbortError'); };

// renderFrame(t) → { data, width, height } a tamaño de supersampling (size × supersample). Se reduce acá con filtro de caja.
export async function exportAnimation(doc, renderFrame, options) {
  const { format = 'gif', size = 112, supersample = 2, currentFrame = 0, fps = doc.fps, matte = [255, 255, 255], threshold = 128, dither = 0, columns = 0, onProgress, signal, step = 1 } = options;
  const { times } = exportPlan(doc, options);
  if (!Array.isArray(matte) || matte.length !== 3 || matte.some((v) => !Number.isFinite(v) || v < 0 || v > 255) || !Number.isFinite(threshold) || threshold < 1 || threshold > 255 || !Number.isFinite(dither) || dither < 0 || dither > 1) throw new Error('Color de borde, umbral o tramado inválidos');
  checkAbort(signal);
  const frames = [];
  for (let i = 0; i < times.length; i += 1) {
    checkAbort(signal);
    const big = await renderFrame(times[i]);
    checkAbort(signal);
    frames.push(downscaleBox(big, supersample));
    onProgress?.((i + 1) / times.length);
  }
  checkAbort(signal);
  const { width, height } = frames[0];
  const name = (doc.name || 'emote').replace(/[^\w.-]+/g, '_');
  if (format === 'png') return { bytes: encodePng(frames[0].data, width, height), name: `${name}.png`, mime: formats.png.mime, frames: 1, width, height };
  if (format === 'webp') {
    // WebP de un cuadro via canvas (el animado completo requiere librería externa por ahora)
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    const img = new ImageData(new Uint8ClampedArray(frames[0].data), width, height);
    ctx.putImageData(img, 0, 0);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/webp', 0.9));
    if (!blob || blob.type !== 'image/webp') throw new Error('Este navegador no puede codificar WebP. Elegí PNG.');
    checkAbort(signal);
    const buf = await blob.arrayBuffer();
    return { bytes: new Uint8Array(buf), name: `${name}.webp`, mime: formats.webp.mime, frames: 1, width, height };
  }
  if (format === 'gif') return { bytes: encodeGif(frames, { fps: fps / step, loop: doc.loop, matte, threshold, dither }), name: `${name}.gif`, mime: formats.gif.mime, frames: frames.length, width, height };
  if (format === 'apng') return { bytes: encodeApng(frames, { fps: fps / step, loops: doc.loop ? 0 : 1 }), name: `${name}_anim.png`, mime: formats.apng.mime, frames: frames.length, width, height };
  if (format === 'sheet') {
    const sheet = spriteSheet(frames, columns);
    return { bytes: encodePng(sheet.data, sheet.width, sheet.height), name: `${name}_sheet_${sheet.columns}x${sheet.rows}.png`, mime: formats.sheet.mime, frames: frames.length, width: sheet.width, height: sheet.height };
  }
  if (format === 'zip') {
    const files = {};
    frames.forEach((frame, i) => { files[`${name}_${String(i).padStart(4, '0')}.png`] = [encodePng(frame.data, width, height), { level: 0 }]; });
    return { bytes: zipSync(files), name: `${name}_frames.zip`, mime: formats.zip.mime, frames: frames.length, width, height };
  }
  throw new Error(`Formato desconocido: ${format}`);
}
