// Nodos de animación: definiciones reutilizables (sub-composiciones con su propia duración, fps y capas) e instancias
// (capas de tipo `node` que las reproducen con inicio, velocidad, bucle, efectos y mezcla propios). Todas las operaciones
// son puras: devuelven un documento nuevo. Los píxeles siguen en `doc.assets`, compartidos por todos los nodos.
import { addLayer, baseDefaults, getLayer, isHiddenByFolder, newId, updateLayer, getFolders } from './docModel.js';
import { createFx, fxCatalog, maxFxPerNode, parseFxProp } from './nodeFx.js';
import { clipDefaults, clipLimits, edgeModes, loopModes } from './nodeTime.js';
import { maxNodeDepth } from './nodeEval.js';

export const maxNodes = 200;
export const getNodes = (doc) => doc.nodes ?? {};
export const getNode = (doc, id) => (doc.nodes && Object.hasOwn(doc.nodes, id) ? doc.nodes[id] : null);
export const nodeList = (doc) => Object.values(getNodes(doc));
const withNodes = (doc, nodes) => ({ ...doc, nodes });

export const createNodeLayer = ({ name = 'Nodo', nodeId, pivot = [0, 0], parent = null, start = 0 } = {}) => ({
  id: newId('L'), name, kind: 'node', parent, visible: true, nodeId, x: 0, y: 0, w: 0, h: 0, pivot: [...pivot],
  base: { ...baseDefaults }, tracks: {}, modifiers: [], blend: 'normal', fx: [], clip: { ...clipDefaults(), start },
});

// ---------- grafo de nodos ----------
// Cantidad máxima de nodos anidados en cadena (Infinity si hay un ciclo).
export function nodeGraphDepth(doc) {
  const memo = new Map();
  const visiting = new Set();
  const depth = (id) => {
    if (memo.has(id)) return memo.get(id);
    if (visiting.has(id)) return Infinity;
    visiting.add(id);
    let best = 1;
    for (const layer of getNode(doc, id)?.layers ?? []) if (layer.kind === 'node') best = Math.max(best, 1 + depth(layer.nodeId));
    visiting.delete(id);
    memo.set(id, best);
    return best;
  };
  return Math.max(0, ...Object.keys(getNodes(doc)).map(depth));
}

// ¿Se puede poner una instancia de `nodeId` dentro del nodo `containerId` (null = documento principal)?
export function canInstantiate(doc, containerId, nodeId) {
  if (!getNode(doc, nodeId)) return false;
  if (!containerId) return true;
  const container = getNode(doc, containerId);
  if (!container) return false;
  const probe = withNodes(doc, { ...doc.nodes, [containerId]: { ...container, layers: [...container.layers, { kind: 'node', nodeId }] } });
  return nodeGraphDepth(probe) <= maxNodeDepth;
}

// Dónde se usa un nodo: [{ container: null | idDeNodo, layer }].
export function nodeInstances(doc, nodeId) {
  const found = doc.layers.filter((layer) => layer.kind === 'node' && layer.nodeId === nodeId).map((layer) => ({ container: null, layer }));
  for (const def of nodeList(doc)) for (const layer of def.layers) if (layer.kind === 'node' && layer.nodeId === nodeId) found.push({ container: def.id, layer });
  return found;
}
export const nodeUsage = (doc, nodeId) => nodeInstances(doc, nodeId).length;

const uniqueName = (doc, base) => {
  const names = new Set(nodeList(doc).map((def) => def.name));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n += 1;
  return `${base} ${n}`;
};

// ---------- definiciones ----------
export function createNodeDefinition(doc, { name, duration = doc.duration, fps = doc.fps, loop = doc.loop, layers = [], folders = [] } = {}) {
  if (nodeList(doc).length >= maxNodes) throw new Error(`Se alcanzó el máximo de ${maxNodes} nodos.`);
  const def = { id: newId('N'), name: uniqueName(doc, name || 'Nodo'), duration, fps, loop: loop !== false, layers, folders };
  return [withNodes(doc, { ...getNodes(doc), [def.id]: def }), def];
}

export function updateNode(doc, nodeId, patch) {
  const def = getNode(doc, nodeId);
  if (!def) return doc;
  const next = { ...def };
  if (typeof patch.name === 'string' && patch.name.trim()) next.name = patch.name.trim().slice(0, 80);
  if (Number.isInteger(patch.duration)) next.duration = Math.max(1, Math.min(36000, patch.duration));
  if (Number.isFinite(patch.fps)) next.fps = Math.max(1, Math.min(120, Math.round(patch.fps)));
  if (typeof patch.loop === 'boolean') next.loop = patch.loop;
  return withNodes(doc, { ...doc.nodes, [nodeId]: next });
}

export function duplicateNode(doc, nodeId) {
  const def = getNode(doc, nodeId);
  if (!def) throw new Error('El nodo no existe.');
  return createNodeDefinition(doc, { name: `${def.name} copia`, duration: def.duration, fps: def.fps, loop: def.loop, layers: def.layers, folders: def.folders ?? [] });
}

export function deleteNode(doc, nodeId) {
  const used = nodeUsage(doc, nodeId);
  if (used) throw new Error(`El nodo se usa en ${used} ${used === 1 ? 'lugar' : 'lugares'}: eliminá primero sus instancias.`);
  const { [nodeId]: removed, ...rest } = getNodes(doc);
  void removed;
  return withNodes(doc, rest);
}

// Centro del arte de un nodo (en coordenadas del documento): pivote razonable para su instancia.
function layersCenter(layers, fallback) {
  const images = layers.filter((layer) => layer.kind === 'image');
  if (!images.length) return fallback;
  const x0 = Math.min(...images.map((layer) => layer.x));
  const y0 = Math.min(...images.map((layer) => layer.y));
  const x1 = Math.max(...images.map((layer) => layer.x + layer.w));
  const y1 = Math.max(...images.map((layer) => layer.y + layer.h));
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

// ---------- instancias ----------
// Instancia de un nodo existente dentro del documento (o del nodo `containerId` si se está editando uno). Arranca en `time`.
export function addNodeInstance(doc, nodeId, { containerId = null, time = 0, parent = null } = {}) {
  const def = getNode(doc, nodeId);
  if (!def) throw new Error('El nodo no existe.');
  if (!canInstantiate(doc, containerId, nodeId)) throw new Error('Un nodo no puede contener una instancia de sí mismo ni superar 8 niveles de anidación.');
  const layer = createNodeLayer({ name: def.name, nodeId, pivot: layersCenter(def.layers, [doc.width / 2, doc.height / 2]), parent, start: Math.max(0, Math.round(time)) });
  return [addLayer(doc, layer), layer];
}

// Nodo vacío con una instancia lista para entrar a editar.
export function createEmptyNode(doc, { name = 'Nodo', containerId = null, time = 0 } = {}) {
  const [withDef, def] = createNodeDefinition(doc, { name });
  return addNodeInstance(withDef, def.id, { containerId, time }).concat([def]);
}

// Capas dentro de una carpeta (incluye las de sus subcarpetas).
export function layerIdsInFolder(doc, folderId) {
  const folders = getFolders(doc);
  const inside = new Set([folderId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const folder of folders) if (!inside.has(folder.id) && folder.folder && inside.has(folder.folder)) { inside.add(folder.id); grew = true; }
  }
  return doc.layers.filter((layer) => layer.folder && inside.has(layer.folder)).map((layer) => layer.id);
}

// Convierte capas en un nodo: las capas (y sus hijos del rig) pasan a la definición y en su lugar queda una instancia.
// Sin cambios visibles: el nodo hereda duración, fps y bucle del documento y la instancia arranca en el cuadro 0.
export function nodeFromLayers(doc, layerIds, { name } = {}) {
  const wanted = new Set(layerIds);
  for (let grew = true; grew;) {
    grew = false;
    for (const layer of doc.layers) if (!wanted.has(layer.id) && layer.parent && wanted.has(layer.parent)) { wanted.add(layer.id); grew = true; }
  }
  const moved = doc.layers.filter((layer) => wanted.has(layer.id));
  if (!moved.length) throw new Error('Elegí al menos una capa para convertir en nodo.');
  const outsideParents = [...new Set(moved.filter((layer) => !wanted.has(layer.parent)).map((layer) => layer.parent ?? null))];
  if (outsideParents.length > 1) throw new Error('Las capas elegidas cuelgan de padres distintos: agrupalas bajo un mismo padre (o en una carpeta) antes de convertirlas.');
  const warnings = [];
  for (const layer of doc.layers) {
    for (const mod of layer.modifiers ?? []) {
      if (mod.type !== 'follow' || !mod.source) continue;
      if (wanted.has(layer.id) !== wanted.has(mod.source)) warnings.push(`«${layer.name}» seguía a otra capa que quedó en distinto lado del nodo: revisá su modificador «Seguir».`);
    }
  }
  const inner = moved.map((layer) => ({ ...layer, parent: wanted.has(layer.parent) ? layer.parent : null, folder: null, visible: layer.visible !== false && !isHiddenByFolder(doc, layer) }));
  const [withDef, def] = createNodeDefinition(doc, { name: name || moved[0].name, layers: inner });
  const instance = createNodeLayer({ name: def.name, nodeId: def.id, pivot: layersCenter(moved, [doc.width / 2, doc.height / 2]), parent: outsideParents[0] ?? null });
  instance.clip.loop = doc.loop === false ? 'once' : 'loop';
  const topIndex = Math.max(...moved.map((layer) => doc.layers.indexOf(layer)));
  const layers = [...doc.layers.slice(0, topIndex + 1).filter((layer) => !wanted.has(layer.id)), instance, ...doc.layers.slice(topIndex + 1)];
  const next = { ...withDef, layers };
  if (nodeGraphDepth(next) > maxNodeDepth) throw new Error('El nodo superaría 8 niveles de anidación.');
  return { doc: next, layer: instance, warnings };
}

// La instancia pasa a tener su propia copia de la definición (editarla ya no cambia a las otras instancias).
export function makeInstanceUnique(doc, layerId) {
  const layer = getLayer(doc, layerId);
  if (!layer || layer.kind !== 'node') return doc;
  const [withCopy, copy] = duplicateNode(doc, layer.nodeId);
  return updateLayer(withCopy, layerId, { nodeId: copy.id, name: copy.name });
}

// ---------- reproducción de la instancia ----------
export function sanitizeClip(patch) {
  const out = {};
  if (patch.start !== undefined && Number.isFinite(patch.start)) out.start = Math.max(0, Math.min(36000, Math.round(patch.start)));
  if (patch.length !== undefined) out.length = patch.length === null || !(patch.length >= 1) ? null : Math.min(36000, Math.round(patch.length));
  if (patch.speed !== undefined && Number.isFinite(patch.speed)) out.speed = Math.max(clipLimits.speedMin, Math.min(clipLimits.speedMax, patch.speed));
  if (patch.trimIn !== undefined && Number.isFinite(patch.trimIn)) out.trimIn = Math.max(0, patch.trimIn);
  if (patch.trimOut !== undefined) out.trimOut = patch.trimOut === null || !(patch.trimOut > 0) ? null : patch.trimOut;
  if (loopModes.includes(patch.loop)) out.loop = patch.loop;
  if (edgeModes.includes(patch.before)) out.before = patch.before;
  if (edgeModes.includes(patch.after)) out.after = patch.after;
  if (typeof patch.reverse === 'boolean') out.reverse = patch.reverse;
  if (typeof patch.stepped === 'boolean') out.stepped = patch.stepped;
  return out;
}

export function setClip(doc, layerId, patch) {
  const layer = getLayer(doc, layerId);
  if (!layer || layer.kind !== 'node') return doc;
  return updateLayer(doc, layerId, { clip: { ...clipDefaults(), ...(layer.clip ?? {}), ...sanitizeClip(patch) } });
}

// ---------- efectos de la instancia ----------
export function addFx(doc, layerId, type) {
  const layer = getLayer(doc, layerId);
  if (!layer || layer.kind !== 'node' || !fxCatalog[type]) return [doc, null];
  if ((layer.fx ?? []).length >= maxFxPerNode) throw new Error(`Cada nodo admite hasta ${maxFxPerNode} efectos.`);
  const fx = createFx(type, newId('X'));
  return [updateLayer(doc, layerId, { fx: [...(layer.fx ?? []), fx] }), fx];
}

export function updateFx(doc, layerId, fxId, patch) {
  const layer = getLayer(doc, layerId);
  if (!layer) return doc;
  const safe = {};
  if (typeof patch.enabled === 'boolean') safe.enabled = patch.enabled;
  if (typeof patch.color === 'string' && /^#[0-9a-f]{6}$/i.test(patch.color)) safe.color = patch.color;
  return updateLayer(doc, layerId, { fx: (layer.fx ?? []).map((fx) => (fx.id === fxId ? { ...fx, ...safe } : fx)) });
}

export function removeFx(doc, layerId, fxId) {
  const layer = getLayer(doc, layerId);
  if (!layer) return doc;
  const owns = (prop) => parseFxProp(prop)?.fxId === fxId;
  return updateLayer(doc, layerId, {
    fx: (layer.fx ?? []).filter((fx) => fx.id !== fxId),
    tracks: Object.fromEntries(Object.entries(layer.tracks).filter(([prop]) => !owns(prop))),
    modifiers: (layer.modifiers ?? []).filter((mod) => !owns(mod.prop)),
  });
}

export function moveFx(doc, layerId, fxId, delta) {
  const layer = getLayer(doc, layerId);
  const list = [...(layer?.fx ?? [])];
  const i = list.findIndex((fx) => fx.id === fxId);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return doc;
  [list[i], list[j]] = [list[j], list[i]];
  return updateLayer(doc, layerId, { fx: list });
}
