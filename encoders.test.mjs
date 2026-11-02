import assert from 'node:assert/strict';
import { decodePng, encodeApng, encodePng, listChunks } from '../src/io/png.js';
import { encodeGif, flattenFrame, gifDelays } from '../src/io/gif.js';
import { downscaleBox, spriteSheet, unpremultiplyFlip } from '../src/io/pixels.js';

// imagen de prueba 16×12: disco rojo opaco con borde semitransparente sobre fondo transparente
const W = 16;
const H = 12;
const make = (shift = 0) => {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
    const d = Math.hypot(x - 8 + shift, y - 6);
    const a = d < 3.5 ? 255 : d < 4.5 ? 128 : 0;
    data.set([220, 40, 60, a], (y * W + x) * 4);
  }
  return { data, width: W, height: H };
};

// PNG: roundtrip exacto incluido el alfa parcial
{
  const frame = make();
  const bytes = encodePng(frame.data, W, H);
  assert.deepEqual([...bytes.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const back = decodePng(bytes);
  assert.equal(back.width, W);
  assert.deepEqual([...back.data], [...frame.data], 'PNG sin pérdidas con transparencia');
  assert.ok(listChunks(bytes).every((c) => c.crcOk), 'CRC válidos');
}
// APNG: estructura (acTL, fcTL/fdAT con secuencia contigua) y primer cuadro = imagen por defecto
{
  const frames = [make(0), make(1), make(2), make(3)];
  const bytes = encodeApng(frames, { fps: 25 });
  const chunks = listChunks(bytes);
  assert.ok(chunks.every((c) => c.crcOk));
  const types = chunks.map((c) => c.type);
  assert.equal(types[0], 'IHDR');
  assert.equal(types[1], 'acTL');
  assert.equal(types.filter((t) => t === 'fcTL').length, 4);
  assert.equal(types.filter((t) => t === 'IDAT').length, 1);
  assert.equal(types.filter((t) => t === 'fdAT').length, 3);
  const act = chunks[1].data;
  assert.equal(act[3], 4, 'num_frames');
  assert.equal(act[7], 0, 'num_plays = 0 (infinito)');
  const seqs = chunks.filter((c) => c.type === 'fcTL' || c.type === 'fdAT').map((c) => (c.data[0] << 24) | (c.data[1] << 16) | (c.data[2] << 8) | c.data[3]);
  assert.deepEqual(seqs, [0, 1, 2, 3, 4, 5, 6]);
  const fctl = chunks.find((c) => c.type === 'fcTL').data;
  assert.equal(((fctl[20] << 8) | fctl[21]) / ((fctl[22] << 8) | fctl[23]), 1 / 25, 'retardo = 1/fps exacto');
  assert.deepEqual([...decodePng(bytes).data], [...frames[0].data], 'cuadro por defecto = primero');
}
// GIF: cabecera, bucle infinito, transparencia, un GCE por cuadro y píxeles transparentes donde el alfa era bajo
{
  const frames = [make(0), make(1), make(2)];
  const bytes = encodeGif(frames, { fps: 24, matte: [255, 255, 255] });
  assert.equal(String.fromCharCode(...bytes.slice(0, 6)), 'GIF89a');
  assert.equal(bytes[6] | (bytes[7] << 8), W);
  assert.equal(bytes[8] | (bytes[9] << 8), H);
  const text = Buffer.from(bytes).toString('latin1');
  assert.ok(text.includes('NETSCAPE2.0'), 'extensión de bucle');
  let gce = 0;
  for (let i = 0; i < bytes.length - 7; i += 1) if (bytes[i] === 0x21 && bytes[i + 1] === 0xF9 && bytes[i + 2] === 4) { gce += 1; assert.equal(bytes[i + 3] & 1, 1, 'flag de transparencia'); assert.equal((bytes[i + 3] >> 2) & 7, 2, 'dispose = restaurar al fondo'); }
  assert.equal(gce, 3);
  assert.equal(bytes[bytes.length - 1], 0x3B);
  const flat = flattenFrame(frames[0], { matte: [255, 255, 255], threshold: 128 });
  assert.equal(flat.solid[0], 0, 'esquina transparente');
  assert.equal(flat.solid[6 * W + 8], 1, 'centro opaco');
  assert.equal(flat.solid[6 * W + 12], 1, 'borde con alfa 128 ≥ umbral 128 queda opaco, mezclado con el matte');
  const edge = (6 * W + 12) * 4;
  assert.ok(flat.rgb[edge + 1] > 100, 'el borde se aclara hacia el matte blanco');
}
// retardos que promedian el fps exacto (24 fps → 100/24 cs)
{
  const d = gifDelays(24, 24);
  assert.equal(d.reduce((s, v) => s + v, 0), 100, '24 cuadros a 24 fps duran exactamente 1 s');
  assert.ok(d.every((v) => v === 4 || v === 5));
  assert.deepEqual(gifDelays(5, 20), [5, 5, 5, 5, 5]);
}
// reducción por caja: promedio premultiplicado (un borde mitad opaco no oscurece el color)
{
  const data = new Uint8ClampedArray([200, 100, 50, 255, 0, 0, 0, 0, 200, 100, 50, 255, 0, 0, 0, 0]);
  const small = downscaleBox({ data, width: 2, height: 2 }, 2);
  assert.deepEqual([...small.data], [200, 100, 50, 128]);
}
// premultiplicado → recto y volteo
{
  const pre = new Uint8Array([100, 50, 25, 128, 0, 0, 0, 0, 10, 20, 30, 255, 0, 0, 0, 0]); // 2×2, fila 0 = abajo
  const out = unpremultiplyFlip(pre, 2, 2);
  assert.deepEqual([...out.slice(0, 4)], [10, 20, 30, 255], 'la fila inferior de GL pasa a ser la última');
  assert.ok(Math.abs(out[8] - 199) <= 1 && out[11] === 128);
}
// hoja de sprites
{
  const frames = Array.from({ length: 5 }, (_, i) => ({ data: new Uint8ClampedArray(2 * 2 * 4).fill(i * 10 + 1), width: 2, height: 2 }));
  const sheet = spriteSheet(frames, 3);
  assert.equal(sheet.width, 6);
  assert.equal(sheet.height, 4);
  assert.equal(sheet.data[(0 * 6 + 2) * 4], 11, 'cuadro 1 en la segunda columna');
  assert.equal(sheet.data[(2 * 6 + 0) * 4], 31, 'cuadro 3 en la segunda fila');
}
console.log('encoders ok');
