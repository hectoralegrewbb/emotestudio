// Comprueba que el documento liviano (sin píxeles) produce la misma geometría que el completo.
import assert from 'node:assert/strict';
import { createDocument, createImageLayer, createEmitterLayer, addLayer, setKeyframe, newId } from '../src/core/docModel.js';
import { evaluateFrame } from '../src/core/pose.js';
import { lightDoc } from '../src/app/poseClient.js';

const asset = { width: 32, height: 32, data: new Uint8ClampedArray(32 * 32 * 4) };
let doc = createDocument({ width: 128, height: 128, duration: 24 });
const assetId = newId('A');
doc.assets[assetId] = asset;
const layer = createImageLayer(doc, { name: 'capa', assetId, asset, x: 10, y: 20, meshCell: 8 });
doc = addLayer(doc, layer);
doc = setKeyframe(doc, layer.id, 'rot', 12, 30, 'linear');

const em = createEmitterLayer({ name: 'part', assetId, x: 40, y: 40 });
doc = addLayer(doc, em);

const full = evaluateFrame(doc, 6);
const light = evaluateFrame(lightDoc(doc), 6);

assert.equal(full.length, light.length, 'misma cantidad de items');
for (let i = 0; i < full.length; i++) {
  assert.equal(full[i].layerId, light[i].layerId);
  assert.deepEqual(Array.from(full[i].positions), Array.from(light[i].positions), `posiciones item ${i}`);
  if (full[i].alphas) assert.deepEqual(Array.from(full[i].alphas), Array.from(light[i].alphas));
}
console.log('poseClient lightDoc ok');
