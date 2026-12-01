// Worker de evaluación de pose. Recibe un documento liviano (assets solo con width/height) + tiempo,
// corre evaluateFrame y devuelve los items transfiriendo los buffers (también los de grupos de nodos).
import { evaluateFrame } from '../core/pose.js';
import { collectTransfers } from '../core/frameItems.js';

let cachedDoc = null;
self.onmessage = (event) => {
  const { id, doc, t } = event.data;
  try {
    if (doc) cachedDoc = doc;
    const items = evaluateFrame(cachedDoc, t);
    self.postMessage({ id, items }, collectTransfers(items));
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) });
  }
};
