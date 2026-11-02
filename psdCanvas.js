// ag-psd necesita un «fabricante de canvas» aunque leamos con useImageData. En el navegador usa document; sin DOM (pruebas en Node) usa un sustituto en memoria.
import { initializeCanvas } from '../../vendor/psd.js';

let ready = false;
export function ensurePsdCanvas() {
  if (ready) return;
  ready = true;
  if (typeof document !== 'undefined') {
    const make = (width, height) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas;
    };
    initializeCanvas(make, (data, width, height) => make(width || 1, height || 1)); // miniaturas JPEG: no se usan (skipThumbnail)
    return;
  }
  const memoryCanvas = (width, height) => ({
    width, height,
    getContext: () => ({
      createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
      putImageData() {}, drawImage() {},
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    }),
  });
  initializeCanvas(memoryCanvas, (data, width, height) => memoryCanvas(width || 1, height || 1));
}
