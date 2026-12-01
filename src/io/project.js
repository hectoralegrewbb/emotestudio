// Proyecto .emote (zip): project.json (documento sin píxeles) + assets/<id>.png (RGBA sin premultiplicar). Sin DOM: funciona en Node y navegador.
import { unzipSync, zipSync } from '../../vendor/fflate.js';
import { decodePng, encodePng } from './png.js';
import { fxCatalog, isHexColor, maxFxPerNode } from '../core/nodeFx.js';
import { edgeModes, loopModes } from '../core/nodeTime.js';
import { maxNodeDepth } from '../core/nodeEval.js';
import { maxNodes, nodeGraphDepth } from '../core/nodes.js';

export function saveProject(doc) {
  const assets = {};
  const meta = {};
  Object.entries(doc.assets).forEach(([id, asset]) => {
    assets[`assets/${id}.png`] = [encodePng(asset.data, asset.width, asset.height), { level: 0 }];
    meta[id] = { width: asset.width, height: asset.height };
  });
  const json = JSON.stringify({ ...doc, assets: meta }, (key, value) => (ArrayBuffer.isView(value) ? Array.from(value) : value));
  return zipSync({ 'project.json': new TextEncoder().encode(json), ...assets });
}

export function loadProject(bytes) {
  if (bytes.length > 128 * 1024 * 1024) throw new Error('El archivo supera 128 MB');
  let expanded = 0, entries = 0;
  const files = unzipSync(bytes, { filter: (entry) => {
    expanded += entry.originalSize; entries++;
    if (expanded > 384 * 1024 * 1024 || entry.originalSize > 128 * 1024 * 1024 || entries > 2000) throw new Error('El archivo comprimido supera los límites del editor');
    return entry.name === 'project.json' || /^assets\/[a-zA-Z0-9_-]+\.png$/.test(entry.name);
  } });
  if (!files['project.json']) throw new Error('El archivo no es un proyecto de Emote Studio (falta project.json)');
  if (files['project.json'].length > 32 * 1024 * 1024) throw new Error('El proyecto tiene demasiados datos de edición');
  const doc = JSON.parse(new TextDecoder().decode(files['project.json']));
  validateProject(doc, false);
  const assets = {};
  Object.keys(doc.assets ?? {}).forEach((id) => {
    const file = files[`assets/${id}.png`];
    if (!file) throw new Error(`Falta la imagen ${id} dentro del proyecto`);
    const meta = doc.assets[id];
    if (file.length < 33 || ![137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => file[i] === v)) throw new Error('Imagen de proyecto inválida');
    const header = new DataView(file.buffer, file.byteOffset, file.byteLength);
    if (header.getUint32(16) !== meta.width || header.getUint32(20) !== meta.height || file[24] !== 8 || ![2, 6].includes(file[25]) || file[28] !== 0) throw new Error('Dimensiones o codificación de imagen inválidas');
    assets[id] = decodePng(file);
  });
  const result = { ...doc, assets };
  validateProject(result);
  return result;
}

// Validación en el borde: archivo .emote y copia de recuperación local.
const layerKinds = ['null', 'image', 'emitter', 'node'];
const maxTotalNodeLayers = 5000;

export function validateProject(doc, pixels = true) {
  const fail = (message) => { throw new Error(`Proyecto inválido: ${message}. Abrí una copia válida o volvé a importar el arte.`); };
  const finite = (v) => typeof v === 'number' && Number.isFinite(v);
  const dim = (v) => Number.isInteger(v) && v > 0 && v <= 8192;
  if (!doc || doc.version !== 1 || typeof doc.name !== 'string' || !dim(doc.width) || !dim(doc.height) || !finite(doc.fps) || doc.fps < 1 || doc.fps > 120 || !Number.isInteger(doc.duration) || doc.duration < 1 || doc.duration > 36000 || !Array.isArray(doc.layers) || doc.layers.length > 1000 || !doc.assets || typeof doc.assets !== 'object' || Array.isArray(doc.assets)) fail('cabecera o versión no compatible');
  const safeId = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id) && !['__proto__', 'constructor', 'prototype'].includes(id);
  let totalPixels = 0;
  for (const [id, asset] of Object.entries(doc.assets)) {
    if (!safeId(id) || !asset || !dim(asset.width) || !dim(asset.height)) fail('imagen sin dimensiones válidas');
    totalPixels += asset.width * asset.height;
    if (totalPixels > 64 * 1024 * 1024) fail('las imágenes superan 64 megapíxeles en total');
    if (pixels && (!(asset.data instanceof Uint8Array || asset.data instanceof Uint8ClampedArray) || asset.data.length !== asset.width * asset.height * 4)) fail('píxeles incompletos');
  }
  if (doc.nodes !== undefined && (!doc.nodes || typeof doc.nodes !== 'object' || Array.isArray(doc.nodes))) fail('nodos inválidos');
  const ctx = { doc, fail, finite, safeId };
  validateLayerList(doc.layers, ctx);
  validateFolders(doc.folders, ctx);
  validateNodes(doc, ctx);
  return doc;
}

function validateClip(clip, { fail, finite }) {
  if (clip === undefined) return;
  const ok = clip && typeof clip === 'object' && finite(clip.start ?? 0) && finite(clip.speed ?? 1) && finite(clip.trimIn ?? 0)
    && (clip.length == null || finite(clip.length)) && (clip.trimOut == null || finite(clip.trimOut))
    && loopModes.includes(clip.loop ?? 'loop') && edgeModes.includes(clip.before ?? 'hide') && edgeModes.includes(clip.after ?? 'hide');
  if (!ok) fail('reproducción de nodo inválida');
}

function validateFxList(list, { fail, finite, safeId }) {
  if (list === undefined) return;
  const bad = (fx) => !fx || !safeId(fx.id) || !Object.hasOwn(fxCatalog, fx.type) || (fx.color !== undefined && !isHexColor(fx.color)) || !fx.params || typeof fx.params !== 'object'
    || !Object.entries(fx.params).every(([key, value]) => fxCatalog[fx.type].params.some((param) => param.key === key) && finite(value));
  if (!Array.isArray(list) || list.length > maxFxPerNode || list.some(bad)) fail('efectos de nodo inválidos');
}

// Capas de un documento o de un nodo: campos, mallas, claves y jerarquía de padres.
function validateLayerList(layers, ctx, where = '') {
  const { doc, fail, finite, safeId } = ctx;
  const ids = new Set();
  for (const layer of layers) {
    if (!layer || !safeId(layer.id) || ids.has(layer.id) || typeof layer.name !== 'string' || !layerKinds.includes(layer.kind)) fail(`capa o identificador duplicado${where}`);
    ids.add(layer.id);
    if (!Array.isArray(layer.pivot) || layer.pivot.length !== 2 || !layer.pivot.every(finite) || !layer.base || !layer.tracks || !Object.values(layer.base).every(finite)) fail(`transformación inválida${where}`);
    for (const keys of Object.values(layer.tracks)) {
      if (!Array.isArray(keys) || keys.length > 36000 || keys.some((k, i) => !k || !finite(k.t) || !finite(k.v) || (i && keys[i - 1].t >= k.t))) fail(`keyframes inválidos${where}`);
    }
    if (layer.kind !== 'null' && layer.kind !== 'node' && !Object.hasOwn(doc.assets, layer.assetId)) fail(`falta una imagen de capa${where}`);
    if (layer.kind === 'node') {
      if (typeof layer.nodeId !== 'string' || !Object.hasOwn(doc.nodes ?? {}, layer.nodeId)) fail(`instancia de un nodo inexistente${where}`);
      validateClip(layer.clip, ctx);
      validateFxList(layer.fx, ctx);
    }
    if (layer.kind === 'image') {
      if (![layer.x, layer.y, layer.w, layer.h].every(finite) || layer.w <= 0 || layer.h <= 0 || !layer.mesh || !Array.isArray(layer.mesh.vertices) || layer.mesh.vertices.length % 2 || layer.mesh.vertices.length > 2000000 || !layer.mesh.vertices.every(finite) || !Array.isArray(layer.mesh.triangles) || layer.mesh.triangles.length > 6000000 || layer.mesh.triangles.length % 3 || layer.mesh.triangles.some((v) => !Number.isInteger(v) || v < 0 || v >= layer.mesh.vertices.length / 2) || !Array.isArray(layer.pins) || layer.pins.some((pin) => !finite(pin.x) || !finite(pin.y))) fail(`malla o pines inválidos${where}`);
      if (layer.lattice && (!Number.isInteger(layer.lattice.cols) || !Number.isInteger(layer.lattice.rows) || layer.lattice.cols < 1 || layer.lattice.rows < 1 || layer.lattice.cols > 32 || layer.lattice.rows > 32)) fail(`jaula inválida${where}`);
    }
    if (layer.kind === 'emitter' && (!layer.emitter || !Object.values(layer.emitter).every(finite) || layer.emitter.count < 0 || layer.emitter.count > 1000)) fail(`partículas inválidas${where}`);
  }
  const byId = new Map(layers.map((l) => [l.id, l]));
  for (const layer of layers) {
    const seen = new Set([layer.id]);
    let parent = layer.parent;
    while (parent) {
      if (!byId.has(parent) || seen.has(parent)) fail(`jerarquía de capas circular o incompleta${where}`);
      seen.add(parent); parent = byId.get(parent).parent;
    }
  }
}

function validateFolders(list, { fail, safeId }) {
  if (list !== undefined && !Array.isArray(list)) fail('carpetas inválidas');
  const folders = new Map((list || []).map((f) => [f.id, f]));
  if (folders.size !== (list || []).length) fail('carpetas duplicadas');
  for (const folder of folders.values()) {
    if (!safeId(folder.id) || typeof folder.name !== 'string') fail('carpeta inválida');
    let current = folder; const seen = new Set();
    while (current) {
      if (seen.has(current.id)) fail('carpetas circulares');
      seen.add(current.id);
      if (current.folder && !folders.has(current.folder)) fail('carpeta contenedora inexistente');
      current = folders.get(current.folder);
    }
  }
}

// Definiciones de nodos: cabecera propia, capas con las mismas reglas y sin ciclos ni más de 8 niveles.
function validateNodes(doc, ctx) {
  const { fail, finite, safeId } = ctx;
  if (doc.nodes === undefined) return;
  const entries = Object.entries(doc.nodes);
  if (entries.length > maxNodes) fail('hay demasiados nodos');
  let total = 0;
  for (const [id, def] of entries) {
    if (!safeId(id) || !def || def.id !== id || typeof def.name !== 'string' || !Number.isInteger(def.duration) || def.duration < 1 || def.duration > 36000 || !finite(def.fps) || def.fps < 1 || def.fps > 120 || !Array.isArray(def.layers) || def.layers.length > 1000) fail('nodo inválido');
    total += def.layers.length;
    if (total > maxTotalNodeLayers) fail('los nodos superan el máximo de capas');
    validateLayerList(def.layers, ctx, ` (nodo «${def.name}»)`);
    validateFolders(def.folders, ctx);
  }
  if (nodeGraphDepth(doc) > maxNodeDepth) fail('nodos anidados en círculo o con más de 8 niveles');
}
