// Proyecto .emote (zip): project.json (documento sin píxeles) + assets/<id>.png (RGBA sin premultiplicar). Sin DOM: funciona en Node y navegador.
import { unzipSync, zipSync } from '../../vendor/fflate.js';
import { decodePng, encodePng } from './png.js';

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
  const files = unzipSync(bytes);
  if (!files['project.json']) throw new Error('El archivo no es un proyecto de Emote Studio (falta project.json)');
  const doc = JSON.parse(new TextDecoder().decode(files['project.json']));
  const assets = {};
  Object.keys(doc.assets ?? {}).forEach((id) => {
    const file = files[`assets/${id}.png`];
    if (!file) throw new Error(`Falta la imagen ${id} dentro del proyecto`);
    assets[id] = decodePng(file);
  });
  return { ...doc, assets };
}
