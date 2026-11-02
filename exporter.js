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

export const frameTimes = (doc, { start = 0, end = doc.duration - 1, step = 1 } = {}) => {
  const times = [];
  for (let t = Math.max(0, start); t <= end + 1e-9; t += step) times.push(t);
  return times;
};

// renderFrame(t) → { data, width, height } a tamaño de supersampling (size × supersample). Se reduce acá con filtro de caja.
export async function exportAnimation(doc, renderFrame, options) {
  const { format = 'gif', size = 112, supersample = 2, currentFrame = 0, fps = doc.fps, matte = [255, 255, 255], threshold = 128, dither = 0, columns = 0, onProgress, start, end, step } = options;
  void size;
  const times = format === 'png' ? [currentFrame] : frameTimes(doc, { start, end, step });
  const frames = [];
  for (let i = 0; i < times.length; i += 1) {
    const big = await renderFrame(times[i]);
    frames.push(downscaleBox(big, supersample));
    onProgress?.((i + 1) / times.length);
  }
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
    const buf = await blob.arrayBuffer();
    return { bytes: new Uint8Array(buf), name: `${name}.webp`, mime: formats.webp.mime, frames: 1, width, height };
  }
  if (format === 'gif') return { bytes: encodeGif(frames, { fps, loop: doc.loop, matte, threshold, dither }), name: `${name}.gif`, mime: formats.gif.mime, frames: frames.length, width, height };
  if (format === 'apng') return { bytes: encodeApng(frames, { fps, loops: doc.loop ? 0 : 1 }), name: `${name}_anim.png`, mime: formats.apng.mime, frames: frames.length, width, height };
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
