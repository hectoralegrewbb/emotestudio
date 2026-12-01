// Modelo del documento (JSON puro) y operaciones sobre él. Todas devuelven un documento nuevo (estructura compartida).
// Los píxeles viven aparte en `assets` (imágenes inmutables por id), así deshacer es barato.
import { generateMesh, meshBounds } from './mesh.js';
import { latticeNodeCount, makeLattice } from './deform.js';
import { hasKeyAt, moveKey, removeKey, sampleTrack, setKey, setKeyEasing } from './anim.js';
import { canParent } from './skeleton.js';
import { parseFxProp, readFxParam, writeFxParam } from './nodeFx.js';

let counter = 0;
export const newId = (prefix = 'id') => `${prefix}${Date.now().toString(36)}${(counter += 1).toString(36)}`;

export const baseDefaults = { tx: 0, ty: 0, rot: 0, sx: 1, sy: 1, op: 1 };

export const createDocument = ({ name = 'Emote', width = 512, height = 512, fps = 24, duration = 48 } = {}) => ({
  version: 1, name, width, height, fps, duration, loop: true, layers: [], assets: {},
});

export function createImageLayer(doc, { name, assetId, asset, x = 0, y = 0, meshCell = 16, parent = null, visible = true, opacity = 1 }) {
  const mesh = generateMesh(asset, { cell: meshCell });
  return {
    id: newId('L'), name, kind: 'image', parent, visible, assetId, x, y, w: asset.width, h: asset.height,
    pivot: [x + asset.width / 2, y + asset.height / 2],
    base: { ...baseDefaults, op: opacity }, tracks: {},
    mesh, meshCell, pins: [], pinMode: 'rigid', pinAlpha: 1, lattice: null, modifiers: [],
  };
}
export const createNullLayer = ({ name = 'Control', x = 0, y = 0, parent = null } = {}) => ({
  id: newId('L'), name, kind: 'null', parent, visible: true, x, y, w: 0, h: 0, pivot: [x, y], base: { ...baseDefaults }, tracks: {}, modifiers: [],
});
export const defaultEmitter = () => ({ x: 0, y: 0, count: 8, life: 24, angle: -90, spread: 50, speed: 3, speedVar: 0.4, gravity: 0, size0: 0.6, size1: 1, op0: 1, op1: 0, fadeIn: 0.15, spin: 0, radius: 20, seed: 7 });
export const createEmitterLayer = ({ name = 'Partículas', assetId, asset, x = 0, y = 0, parent = null }) => ({
  id: newId('L'), name, kind: 'emitter', parent, visible: true, assetId, x: 0, y: 0, w: asset?.width ?? 0, h: asset?.height ?? 0, pivot: [x, y],
  base: { ...baseDefaults }, tracks: {}, modifiers: [], emitter: { ...defaultEmitter(), x, y },
});

export const getLayer = (doc, id) => doc.layers.find((layer) => layer.id === id) ?? null;
const mapLayer = (doc, id, fn) => ({ ...doc, layers: doc.layers.map((layer) => (layer.id === id ? fn(layer) : layer)) });

export const addLayer = (doc, layer) => ({ ...doc, layers: [...doc.layers, layer] });
export function removeLayer(doc, id) {
  const victim = getLayer(doc, id);
  if (!victim) return doc;
  // los hijos suben al padre del eliminado
  return { ...doc, layers: doc.layers.filter((layer) => layer.id !== id).map((layer) => (layer.parent === id ? { ...layer, parent: victim.parent } : layer)) };
}
export const updateLayer = (doc, id, patch) => mapLayer(doc, id, (layer) => ({ ...layer, ...patch }));
export const setBase = (doc, id, prop, value) => mapLayer(doc, id, (layer) => ({ ...layer, base: { ...layer.base, [prop]: value } }));

export function setParent(doc, id, parentId) {
  if (!canParent(doc.layers, id, parentId)) return doc;
  return updateLayer(doc, id, { parent: parentId || null });
}
export function moveLayer(doc, id, delta) {
  const i = doc.layers.findIndex((layer) => layer.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= doc.layers.length) return doc;
  const layers = [...doc.layers];
  [layers[i], layers[j]] = [layers[j], layers[i]];
  return { ...doc, layers };
}

// ---- propiedades animables ----
export const pinProp = (id, axis) => `pin.${id}.${axis}`;
export const latProp = (index, axis) => `lat.${index}.${axis}`;

export function restValue(layer, prop) {
  if (prop in baseDefaults) return layer.base?.[prop] ?? baseDefaults[prop];
  const fxValue = readFxParam(layer, prop); // parámetros de efectos de un nodo
  if (fxValue !== null) return fxValue;
  const pin = prop.match(/^pin\.(.+)\.([xy])$/);
  if (pin) return layer.pins?.find((item) => item.id === pin[1])?.[pin[2]] ?? 0;
  return 0; // jaula: offsets en 0
}

// Valor de una propiedad en el cuadro t SIN modificadores (los modificadores se suman en pose.js).
export function trackValue(doc, layer, prop, t) {
  const keys = layer.tracks?.[prop];
  const sampled = keys?.length ? sampleTrack(keys, t, { loop: doc.loop, duration: doc.duration }) : null;
  return sampled ?? restValue(layer, prop);
}

export function setKeyframe(doc, id, prop, t, value, easing) {
  return mapLayer(doc, id, (layer) => ({ ...layer, tracks: { ...layer.tracks, [prop]: setKey(layer.tracks?.[prop], t, value, easing) } }));
}
export function deleteKeyframe(doc, id, prop, t) {
  return mapLayer(doc, id, (layer) => {
    const keys = removeKey(layer.tracks?.[prop], t);
    const tracks = { ...layer.tracks };
    if (keys.length) tracks[prop] = keys; else delete tracks[prop];
    return { ...layer, tracks };
  });
}
export const moveKeyframe = (doc, id, prop, from, to) => mapLayer(doc, id, (layer) => ({ ...layer, tracks: { ...layer.tracks, [prop]: moveKey(layer.tracks?.[prop], from, to) } }));
export const setKeyframeEasing = (doc, id, prop, t, easing) => mapLayer(doc, id, (layer) => ({ ...layer, tracks: { ...layer.tracks, [prop]: setKeyEasing(layer.tracks?.[prop], t, easing) } }));
export const isKeyed = (layer, prop, t) => hasKeyAt(layer.tracks?.[prop], t);

// Edita una propiedad: con autoKey escribe keyframe (o actualiza la base si la pista no existe y no hay autoKey).
export function editProp(doc, id, prop, t, value, { autoKey = true } = {}) {
  const layer = getLayer(doc, id);
  if (!layer) return doc;
  const animated = Boolean(layer.tracks?.[prop]?.length);
  if (animated || autoKey) {
    // primer keyframe de la pista en t > 0: se ancla el valor de reposo en t = 0 para que el movimiento no «empiece ya movido»
    const anchored = !animated && t > 1e-6 ? setKeyframe(doc, id, prop, 0, restValue(layer, prop)) : doc;
    return setKeyframe(anchored, id, prop, t, value);
  }
  if (prop in baseDefaults) return setBase(doc, id, prop, value);
  if (parseFxProp(prop)) return mapLayer(doc, id, (current) => writeFxParam(current, prop, value));
  return doc;
}

// ---- pines y jaula ----
export function addPin(doc, id, x, y) {
  const pin = { id: newId('P'), x, y };
  return [mapLayer(doc, id, (layer) => ({ ...layer, pins: [...(layer.pins ?? []), pin] })), pin];
}
export function removePin(doc, id, pinId) {
  return mapLayer(doc, id, (layer) => {
    const tracks = { ...layer.tracks };
    delete tracks[pinProp(pinId, 'x')];
    delete tracks[pinProp(pinId, 'y')];
    return { ...layer, pins: layer.pins.filter((pin) => pin.id !== pinId), tracks };
  });
}
export function enableLattice(doc, id, cols = 4, rows = 4) {
  return mapLayer(doc, id, (layer) => {
    if (!layer.mesh) return layer;
    return { ...layer, lattice: makeLattice(meshBounds(layer.mesh.vertices), cols, rows, 4) };
  });
}
export function disableLattice(doc, id) {
  return mapLayer(doc, id, (layer) => {
    const tracks = Object.fromEntries(Object.entries(layer.tracks).filter(([key]) => !key.startsWith('lat.')));
    return { ...layer, lattice: null, tracks };
  });
}
export const latticeNodes = (layer) => (layer.lattice ? latticeNodeCount(layer.lattice) : 0);

// Regenera la malla con otra densidad. Los pines se conservan (están en coordenadas locales).
export function regenerateMesh(doc, id, cell) {
  const layer = getLayer(doc, id);
  const asset = layer && doc.assets[layer.assetId];
  if (!layer || !asset?.data) return doc;
  return updateLayer(doc, id, { mesh: generateMesh(asset, { cell }), meshCell: cell, lattice: null, tracks: Object.fromEntries(Object.entries(layer.tracks).filter(([key]) => !key.startsWith('lat.'))) });
}

// ---- modificadores (la parte «nodos» procedural) ----
export const modifierDefaults = {
  wave: { type: 'wave', prop: 'rot', amp: 5, cycles: 1, phase: 0, enabled: true },
  follow: { type: 'follow', prop: 'rot', source: null, sourceProp: 'rot', delay: 3, gain: 0.6, enabled: true },
};
export const addModifier = (doc, id, type) => mapLayer(doc, id, (layer) => ({ ...layer, modifiers: [...(layer.modifiers ?? []), { ...modifierDefaults[type], id: newId('M') }] }));
export const updateModifier = (doc, id, modId, patch) => mapLayer(doc, id, (layer) => ({ ...layer, modifiers: layer.modifiers.map((mod) => (mod.id === modId ? { ...mod, ...patch } : mod)) }));
export const removeModifier = (doc, id, modId) => mapLayer(doc, id, (layer) => ({ ...layer, modifiers: layer.modifiers.filter((mod) => mod.id !== modId) }));

// ---- carpetas (solo organización: ocultar y bloquear conjuntos; no afectan la transformación, para eso está el «padre») ----
export const getFolders = (doc) => doc.folders ?? [];
export const getFolder = (doc, id) => getFolders(doc).find((folder) => folder.id === id) ?? null;

// Carpeta y sus carpetas contenedoras, de la más cercana a la raíz (corta ciclos).
export function folderChain(doc, folderId) {
  const chain = [];
  const seen = new Set();
  let current = getFolder(doc, folderId);
  while (current && !seen.has(current.id)) { seen.add(current.id); chain.push(current); current = current.folder ? getFolder(doc, current.folder) : null; }
  return chain;
}
export const isFolderLocked = (doc, folderId) => folderChain(doc, folderId).some((folder) => folder.locked);
export const isLocked = (doc, layerId) => {
  const layer = getLayer(doc, layerId);
  return Boolean(layer && (layer.locked || isFolderLocked(doc, layer.folder)));
};
export const isHiddenByFolder = (doc, layer) => folderChain(doc, layer.folder).some((folder) => folder.visible === false);

export function addFolder(doc, name = 'Carpeta', parent = null) {
  const folder = { id: newId('F'), name, collapsed: false, locked: false, visible: true, folder: parent };
  return [{ ...doc, folders: [...getFolders(doc), folder] }, folder];
}
export const updateFolder = (doc, id, patch) => ({ ...doc, folders: getFolders(doc).map((folder) => (folder.id === id ? { ...folder, ...patch } : folder)) });
export function removeFolder(doc, id) {
  const victim = getFolder(doc, id);
  if (!victim) return doc;
  const up = victim.folder ?? null; // el contenido sube a la carpeta de arriba
  return {
    ...doc,
    folders: getFolders(doc).filter((folder) => folder.id !== id).map((folder) => (folder.folder === id ? { ...folder, folder: up } : folder)),
    layers: doc.layers.map((layer) => (layer.folder === id ? { ...layer, folder: up } : layer)),
  };
}
export const setLayerFolder = (doc, layerId, folderId) => updateLayer(doc, layerId, { folder: folderId || null });
export function setFolderParent(doc, id, parentId) {
  if (parentId && (parentId === id || folderChain(doc, parentId).some((folder) => folder.id === id))) return doc; // sin ciclos
  return updateFolder(doc, id, { folder: parentId || null });
}
// Bloquea o desbloquea varias capas a la vez (por ejemplo «todas menos la elegida»).
export const setLocked = (doc, ids, locked) => ({ ...doc, layers: doc.layers.map((layer) => (ids.includes(layer.id) ? { ...layer, locked } : layer)) });
