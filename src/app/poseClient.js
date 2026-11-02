// Cliente del worker de pose. Envía un documento sin píxeles y recibe geometría por transferencia.
// Si el worker falla, el llamador puede caer al cálculo sincrónico en main.

export function lightDoc(doc) {
  const assets = {};
  for (const [id, asset] of Object.entries(doc.assets || {})) {
    assets[id] = { width: asset.width || 0, height: asset.height || 0 };
  }
  return { ...doc, assets };
}

export function createPoseClient() {
  let worker = null;
  let nextId = 1;
  const pending = new Map();

  function ensure() {
    if (worker) return worker;
    try {
      worker = new Worker(new URL('../workers/poseWorker.mjs', import.meta.url), { type: 'module' });
      worker.onmessage = (event) => {
        const { id, items, error } = event.data;
        const cb = pending.get(id);
        if (!cb) return;
        pending.delete(id);
        cb(error ? null : items, error || null);
      };
      worker.onerror = () => {
        for (const cb of pending.values()) cb(null, 'worker error');
        pending.clear();
      };
    } catch (err) {
      worker = null;
    }
    return worker;
  }

  return {
    evaluate(doc, t) {
      return new Promise((resolve, reject) => {
        const w = ensure();
        if (!w) return reject(new Error('worker no disponible'));
        const id = nextId++;
        pending.set(id, (items, err) => (err ? reject(new Error(err)) : resolve(items)));
        try {
          w.postMessage({ id, doc: lightDoc(doc), t });
        } catch (err) {
          pending.delete(id);
          reject(err);
        }
      });
    },
    terminate() {
      if (worker) worker.terminate();
      worker = null;
      pending.clear();
    },
  };
}
