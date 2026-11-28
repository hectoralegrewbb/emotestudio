// Cliente del worker: el documento liviano solo se manda cuando cambia su referencia.
export function lightDoc(doc) {
  const assets = {};
  for (const [id, asset] of Object.entries(doc.assets || {})) assets[id] = { width: asset.width || 0, height: asset.height || 0 };
  return { ...doc, assets };
}

export function createPoseClient() {
  let worker = null, failed = false, lastDoc = null, nextId = 1;
  const pending = new Map();
  function stop(message) {
    failed = true;
    worker?.terminate(); worker = null; lastDoc = null;
    for (const { reject, timer } of pending.values()) { clearTimeout(timer); reject(new Error(message)); }
    pending.clear();
  }
  function ensure() {
    if (failed || worker) return worker;
    try {
      worker = new Worker(new URL('../workers/poseWorker.mjs', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data: { id, items, error } }) => {
        const task = pending.get(id);
        if (!task) return;
        pending.delete(id); clearTimeout(task.timer);
        if (error) task.reject(new Error(error)); else task.resolve(items);
      };
      worker.onerror = () => stop('No se pudo calcular la pose en segundo plano');
      worker.onmessageerror = () => stop('Respuesta del worker inválida');
    } catch { stop('Worker no disponible'); }
    return worker;
  }
  return {
    evaluate(doc, t) {
      return new Promise((resolve, reject) => {
        const w = ensure();
        if (!w) { reject(new Error('Worker no disponible')); return; }
        const id = nextId++;
        const timer = setTimeout(() => stop('Tiempo de cálculo excedido'), 5000);
        pending.set(id, { resolve, reject, timer });
        try { w.postMessage({ id, doc: lastDoc === doc ? null : lightDoc(doc), t }); lastDoc = doc; }
        catch { stop('No se pudo enviar el documento al worker'); }
      });
    },
    terminate() { stop('Worker detenido'); },
  };
}
