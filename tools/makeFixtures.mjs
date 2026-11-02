import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Genera un PSD y un ORA de prueba (capas con grupo, multiplicar y recorte) en la carpeta temporal.
import { writeFileSync } from 'node:fs';
import * as psdLib from '../vendor/psd.js';
import { zipSync } from '../vendor/fflate.js';
import { encodePng } from '../src/io/png.js';
const disc = (w, h, cx, cy, rx, ry, [r, g, b]) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2; const a = q < 1 ? 255 : 0; if (a) d.set([r, g, b, a], (y * w + x) * 4); } return { data: d, width: w, height: h }; };
const psd = { width: 300, height: 300, imageData: { data: new Uint8ClampedArray(300*300*4), width: 300, height: 300 }, children: [
  { name: 'cara', left: 50, top: 60, imageData: disc(200, 190, 100, 95, 95, 90, [255, 225, 210]) },
  { name: 'Ojos', children: [
    { name: 'ojo izq', left: 100, top: 130, imageData: disc(30, 40, 15, 20, 14, 19, [40, 30, 60]) },
    { name: 'ojo der', left: 170, top: 130, imageData: disc(30, 40, 15, 20, 14, 19, [40, 30, 60]) },
  ] },
  { name: 'sombra', left: 40, top: 50, blendMode: 'multiply', clipping: true, imageData: disc(220, 210, 110, 105, 108, 100, [200, 150, 170]) },
] };
const bytes = psdLib.writePsd(psd, { generateThumbnail: false, noBackground: true });
writeFileSync(join(tmpdir(), 'fixture.psd'), Buffer.from(bytes));
const png = (w, h, f) => encodePng(f.data, w, h);
const stack = '<?xml version="1.0"?><image w="200" h="200"><stack><layer name="ojo" src="data/o.png" x="80" y="90"/><stack name="Cabeza"><layer name="cara" src="data/c.png" x="30" y="30"/></stack></stack></image>';
writeFileSync(join(tmpdir(), 'fixture.ora'), Buffer.from(zipSync({ mimetype: new TextEncoder().encode('image/openraster'), 'stack.xml': new TextEncoder().encode(stack), 'data/o.png': png(30, 30, disc(30, 30, 15, 15, 14, 14, [20, 20, 40])), 'data/c.png': png(140, 140, disc(140, 140, 70, 70, 68, 68, [255, 210, 190])) })));
console.log('fixtures ok');
