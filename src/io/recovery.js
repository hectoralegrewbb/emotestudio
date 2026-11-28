// Una copia local, structured clone sin codificar PNG ni bloquear la UI en cada edición.
const DB = 'emotestudio.recovery';
let opening;
function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('projects');
    request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); resolve(request.result); };
    request.onerror = () => { opening = null; reject(request.error); };
    request.onblocked = () => { opening = null; reject(new Error('Cerrá otras pestañas para habilitar la recuperación.')); };
  });
  return opening;
}
async function transact(mode, action) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('projects', mode);
    const request = action(tx.objectStore('projects'));
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('No se completó la copia local'));
  });
}
export const readRecovery = () => transact('readonly', (s) => s.get('latest'));
export const writeRecovery = (doc) => transact('readwrite', (s) => s.put({ doc, updatedAt: Date.now() }, 'latest'));
export const clearRecovery = () => transact('readwrite', (s) => s.delete('latest'));
