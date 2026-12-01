// Panel de capas con carpetas: ocultar y bloquear capas o conjuntos, arrastrar capas a carpetas y colapsar.
// Orden: carpetas arriba (con su contenido de frente a fondo), después las capas sin carpeta. Los hijos del «padre» (rig) van sangrados.
import {
  addFolder, folderChain, getFolders, isFolderLocked, isLocked, moveLayer, removeFolder, removeLayer, setFolderParent, setLayerFolder, setLocked, updateFolder, updateLayer,
} from '../core/docModel.js';
import { parentChain } from '../core/skeleton.js';
import { el, rafScheduler } from './dom.js';

const thumbs = new WeakMap();
function thumbnail(assetId, asset) {
  if (!asset?.data) return null;
  if (thumbs.has(asset)) return thumbs.get(asset);
  const full = document.createElement('canvas');
  full.width = asset.width; full.height = asset.height;
  full.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(asset.data), asset.width, asset.height), 0, 0);
  const canvas = document.createElement('canvas');
  const k = 44 / Math.max(asset.width, asset.height);
  canvas.width = Math.max(1, Math.round(asset.width * k));
  canvas.height = Math.max(1, Math.round(asset.height * k));
  canvas.getContext('2d').drawImage(full, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL();
  thumbs.set(asset, url);
  return url;
}

const icons = { null: '✛', emitter: '✦', image: '', node: '◈' };

export class LayerPanel {
  constructor(root, store) {
    this.root = root;
    this.store = store;
    const schedule = rafScheduler(() => this.render());
    store.on((topic) => { if (topic === 'doc' || topic === 'selection') schedule(); });
    this.render();
  }

  render() {
    const { store } = this;
    const doc = store.doc;
    const folders = getFolders(doc);
    const byFolder = (id) => [...doc.layers].reverse().filter((layer) => (layer.folder ?? null) === id && (id === null || folders.some((f) => f.id === id)));
    const orphan = (layer) => layer.folder && !folders.some((f) => f.id === layer.folder);
    const depthInRig = (layer) => parentChain(doc.layers, layer.id).length - 1;

    const folderNode = (folder, depth) => {
      const locked = isFolderLocked(doc, folder.id);
      const children = [...folders.filter((f) => (f.folder ?? null) === folder.id).map((f) => folderNode(f, depth + 1)), ...byFolder(folder.id).map((layer) => this.row(layer, depth + 1, depthInRig(layer)))];
      const head = el('div', { class: `layer-row folder${folder.locked ? ' locked' : ''}`, style: `margin-left:${depth * 12}px`, draggable: 'true',
        onClick: () => store.select(null) },
      el('span', { class: 'eye', title: folder.collapsed ? 'Desplegar' : 'Plegar', text: folder.collapsed ? '▸' : '▾', onClick: (e) => { e.stopPropagation(); store.commit(updateFolder(store.doc, folder.id, { collapsed: !folder.collapsed })); } }),
      el('span', { class: `eye${folder.visible === false ? ' off' : ''}`, title: 'Mostrar / ocultar toda la carpeta', text: '👁', onClick: (e) => { e.stopPropagation(); store.commit(updateFolder(store.doc, folder.id, { visible: folder.visible === false })); } }),
      el('span', { class: 'icon', text: '📁' }),
      el('span', { class: 'name', text: folder.name, title: 'Doble clic para renombrar', onDblclick: (e) => { e.stopPropagation(); const name = window.prompt('Nombre de la carpeta', folder.name); if (name) store.commit(updateFolder(store.doc, folder.id, { name })); } }),
      el('span', { class: `lock${folder.locked ? ' on' : ''}`, title: folder.locked ? 'Desbloquear la carpeta (y todo su contenido)' : 'Bloquear la carpeta: nada de lo que tiene adentro se puede tocar', text: locked ? '🔒' : '🔓', onClick: (e) => { e.stopPropagation(); store.commit(updateFolder(store.doc, folder.id, { locked: !folder.locked })); } }),
      el('span', { class: 'mini', title: 'Eliminar carpeta (las capas quedan afuera)', text: '✕', onClick: (e) => { e.stopPropagation(); store.commit(removeFolder(store.doc, folder.id)); } }));
      head.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', `F:${folder.id}`); });
      this.dropTarget(head, (payload) => {
        if (payload.startsWith('L:')) store.commit(setLayerFolder(store.doc, payload.slice(2), folder.id));
        else if (payload.startsWith('F:')) store.commit(setFolderParent(store.doc, payload.slice(2), folder.id));
      });
      return el('div', {}, head, ...(folder.collapsed ? [] : children));
    };

    const roots = folders.filter((f) => !f.folder || !folders.some((x) => x.id === f.folder));
    const loose = [...doc.layers].reverse().filter((layer) => !layer.folder || orphan(layer));
    const selectedLayer = store.layer;
    const tools = el('div', { class: 'row' },
      el('button', { type: 'button', class: 'btn small', title: 'Carpeta nueva (si hay una capa elegida, entra en ella)', onClick: () => {
        const [next, folder] = addFolder(store.doc, `Carpeta ${getFolders(store.doc).length + 1}`);
        store.commit(selectedLayer ? setLayerFolder(next, selectedLayer.id, folder.id) : next);
      } }, '+ Carpeta'),
      el('button', { type: 'button', class: 'btn small', title: 'Bloquea todas las capas menos la elegida: trabajás en una sin tocar las otras', onClick: () => {
        if (!selectedLayer) return;
        const others = store.doc.layers.filter((layer) => layer.id !== selectedLayer.id).map((layer) => layer.id);
        store.commit(setLocked(updateLayer(store.doc, selectedLayer.id, { locked: false }), others, true));
      } }, '🔒 Aislar'),
      el('button', { type: 'button', class: 'btn small', title: 'Desbloquea todas las capas y carpetas', onClick: () => {
        store.commit({ ...setLocked(store.doc, store.doc.layers.map((l) => l.id), false), folders: getFolders(store.doc).map((f) => ({ ...f, locked: false })) });
      } }, '🔓 Soltar todo'));
    const looseZone = el('div', { class: 'loose-zone' }, ...loose.map((layer) => this.row(layer, 0, depthInRig(layer))));
    this.dropTarget(looseZone, (payload) => { if (payload.startsWith('L:')) store.commit(setLayerFolder(store.doc, payload.slice(2), null)); else if (payload.startsWith('F:')) store.commit(setFolderParent(store.doc, payload.slice(2), null)); });
    this.root.replaceChildren(
      el('h3', { text: `Capas (${doc.layers.length})` }), tools,
      ...(doc.layers.length || folders.length ? [...roots.map((folder) => folderNode(folder, 0)), looseZone] : [el('p', { class: 'hint', text: 'Sin capas. Importá un PSD / ORA o agregá una imagen.' })]),
      el('p', { class: 'hint', text: 'Arrastrá capas a una carpeta para ordenarlas. 🔒 bloquea una capa o una carpeta entera: no se puede mover, deformar ni elegir con el clic, así trabajás en una sin tocar el resto. Las capas ✛ (grupos del PSD) son «padres» que mueven a sus hijos.' }),
    );
  }

  dropTarget(node, onDrop) {
    node.addEventListener('dragover', (e) => { e.preventDefault(); node.classList.add('drop'); });
    node.addEventListener('dragleave', () => node.classList.remove('drop'));
    node.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); node.classList.remove('drop'); const payload = e.dataTransfer.getData('text/plain'); if (payload) onDrop(payload); });
  }

  row(layer, depth, rigDepth) {
    const { store } = this;
    const doc = store.doc;
    const locked = isLocked(doc, layer.id);
    const eye = el('span', { class: `eye${layer.visible === false ? ' off' : ''}`, title: 'Mostrar / ocultar', text: '👁', onClick: (e) => { e.stopPropagation(); store.commit(updateLayer(store.doc, layer.id, { visible: layer.visible === false })); } });
    const url = layer.kind === 'image' ? thumbnail(layer.assetId, doc.assets[layer.assetId]) : null;
    const lead = url ? el('img', { class: 'thumb', src: url, alt: '' }) : el('span', { class: 'icon', text: icons[layer.kind] ?? '' });
    const lockButton = el('span', {
      class: `lock${layer.locked ? ' on' : locked ? ' inherited' : ''}`,
      title: layer.locked ? 'Desbloquear' : locked ? 'Bloqueada por su carpeta' : 'Bloquear: no se puede mover, deformar ni elegir con el clic',
      text: locked ? '🔒' : '🔓',
      onClick: (e) => { e.stopPropagation(); store.commit(updateLayer(store.doc, layer.id, { locked: !layer.locked })); },
    });
    const row = el('div', { class: `layer-row${store.selection === layer.id ? ' sel' : ''}${locked ? ' locked' : ''}`, style: `margin-left:${(depth + rigDepth) * 12}px`, draggable: 'true', onClick: () => store.select(layer.id) },
      eye, lead, el('span', { class: 'name', text: layer.name, title: layer.name }), lockButton,
      ...(layer.kind === 'node' ? [el('span', { class: 'mini', title: 'Entrar a editar este nodo (doble clic en la fila)', text: '⏎', onClick: (e) => { e.stopPropagation(); store.enterNode(layer.nodeId); } })] : []),
      el('span', { class: 'mini', title: 'Subir (más al frente)', text: '▲', onClick: (e) => { e.stopPropagation(); store.commit(moveLayer(store.doc, layer.id, 1)); } }),
      el('span', { class: 'mini', title: 'Bajar (más al fondo)', text: '▼', onClick: (e) => { e.stopPropagation(); store.commit(moveLayer(store.doc, layer.id, -1)); } }),
      el('span', { class: 'mini', title: 'Eliminar capa', text: '✕', onClick: (e) => { e.stopPropagation(); if (isLocked(store.doc, layer.id)) { store.emit('locked'); return; } store.commit(removeLayer(store.doc, layer.id)); store.fixSelection(); } }));
    row.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', `L:${layer.id}`); });
    if (layer.kind === 'node') row.addEventListener('dblclick', () => store.enterNode(layer.nodeId));
    this.dropTarget(row, (payload) => { if (payload.startsWith('L:') && payload.slice(2) !== layer.id) store.commit(setLayerFolder(store.doc, payload.slice(2), layer.folder ?? null)); });
    return row;
  }
}
void folderChain;
