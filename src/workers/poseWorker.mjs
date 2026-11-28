// Worker de evaluación de pose. Recibe un documento liviano (assets solo con width/height) + tiempo,
// corre evaluateFrame y devuelve los items transfiriendo los buffers.
import { evaluateFrame } from '../core/pose.js';

let cachedDoc = null;
self.onmessage = (event) => {
  const { id, doc, t } = event.data;
  try {
    if (doc) cachedDoc = doc;
    const items = evaluateFrame(cachedDoc, t);
    const transfers = [];
    for (const item of items) {
      if (item.positions?.buffer) transfers.push(item.positions.buffer);
      if (item.uvs?.buffer) transfers.push(item.uvs.buffer);
      if (item.alphas?.buffer) transfers.push(item.alphas.buffer);
      if (item.indices?.buffer) transfers.push(item.indices.buffer);
    }
    self.postMessage({ id, items }, transfers);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) });
  }
};
