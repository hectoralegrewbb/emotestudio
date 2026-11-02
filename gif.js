// GIF animado con transparencia. El GIF solo tiene transparencia de 1 bit: los bordes suaves se resuelven así:
//  · alfa ≥ umbral → opaco, mezclado con el color de borde (matte) para que no queden halos si el fondo se parece al matte;
//  · alfa < umbral → transparente.
// Paleta global compartida (sin parpadeo entre cuadros), cuadros con disposición «restaurar al fondo», retardos que promedian el fps exacto.
import { GIFEncoder, applyPalette, quantize } from '../../vendor/gifenc.js';

const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// Retardo de cada cuadro en centésimas: reparte el redondeo para que el promedio sea exactamente 100/fps.
export const gifDelays = (count, fps) => Array.from({ length: count }, (_, i) => Math.max(2, Math.round(((i + 1) * 100) / fps) - Math.round((i * 100) / fps)));

export function flattenFrame(frame, { matte = [255, 255, 255], threshold = 128, dither = 0 }) {
  const { data, width, height } = frame;
  const rgb = new Uint8Array(width * height * 4);
  const solid = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const a = data[i * 4 + 3];
      if (a < threshold) continue;
      solid[i] = 1;
      const k = a / 255;
      const noise = dither ? (bayer[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 32 * dither : 0;
      for (let c = 0; c < 3; c += 1) rgb[i * 4 + c] = Math.max(0, Math.min(255, data[i * 4 + c] * k + matte[c] * (1 - k) + noise));
      rgb[i * 4 + 3] = 255;
    }
  }
  return { rgb, solid, width, height };
}

export function encodeGif(frames, { fps = 24, loop = true, matte = [255, 255, 255], threshold = 128, dither = 0 } = {}) {
  const { width, height } = frames[0];
  const flat = frames.map((frame) => flattenFrame(frame, { matte, threshold, dither }));
  // paleta global: muestreo de los píxeles opacos de todos los cuadros
  const sample = [];
  const stride = Math.max(1, Math.floor((flat.length * width * height) / 120000));
  flat.forEach(({ rgb, solid }) => { for (let i = 0; i < solid.length; i += stride) if (solid[i]) sample.push(rgb[i * 4], rgb[i * 4 + 1], rgb[i * 4 + 2], 255); });
  const palette = sample.length ? quantize(Uint8Array.from(sample), 255, { format: 'rgb565' }) : [[0, 0, 0]];
  while (palette.length < 255) palette.push([0, 0, 0]);
  const transparentIndex = palette.length;
  palette.push([0, 0, 0]);
  const delays = gifDelays(frames.length, fps);
  const gif = GIFEncoder();
  flat.forEach(({ rgb, solid }, n) => {
    const index = applyPalette(rgb, palette.slice(0, 255), 'rgb565');
    for (let i = 0; i < solid.length; i += 1) if (!solid[i]) index[i] = transparentIndex;
    gif.writeFrame(index, width, height, { palette: n === 0 ? palette : undefined, transparent: true, transparentIndex, delay: delays[n] * 10, repeat: loop ? 0 : -1, dispose: 2 });
  });
  gif.finish();
  return gif.bytes();
}
