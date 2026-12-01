import assert from 'node:assert/strict';
import { addLayer, createDocument, createImageLayer, createNullLayer, editProp, getLayer, setKeyframe, updateLayer, addModifier, updateModifier } from '../src/core/docModel.js';
import { evaluateFrame, propValue } from '../src/core/pose.js';
import { clipOf, nodeLocalTime } from '../src/core/nodeTime.js';
import { fxProp, resolveFx } from '../src/core/nodeFx.js';
import { collectTransfers, flattenItems, ghostItems, isGroup, itemsBounds } from '../src/core/frameItems.js';
import {
  addFx, addNodeInstance, canInstantiate, createEmptyNode, createNodeLayer, createNodeDefinition, deleteNode, duplicateNode, getNode, layerIdsInFolder, makeInstanceUnique,
  moveFx, nodeFromLayers, nodeGraphDepth, nodeUsage, removeFx, setClip, updateFx, updateNode,
} from '../src/core/nodes.js';
import { applyScopedDoc, scopedView } from '../src/core/nodeScope.js';
import { loadProject, saveProject, validateProject } from '../src/io/project.js';
import { Store } from '../src/app/store.js';
import { addFolder, setLayerFolder } from '../src/core/docModel.js';

const close = (a, b, tol = 1e-4, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} ${a} vs ${b}`);
const solid = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255) });

// ---- documento de prueba: cabeza (capa vacía) con ojos y boca; los ojos parpadean con keyframes de opacidad ----
function makeDoc() {
  let doc = createDocument({ name: 'Prueba', width: 200, height: 200, fps: 24, duration: 24 });
  doc.assets = { A: solid(40, 40), B: solid(10, 10) };
  const head = createNullLayer({ name: 'Cabeza', x: 100, y: 100 });
  const face = createImageLayer(doc, { name: 'Cara', assetId: 'A', asset: doc.assets.A, x: 80, y: 80, meshCell: 20, parent: head.id });
  const eyeL = createImageLayer(doc, { name: 'Ojo izq', assetId: 'B', asset: doc.assets.B, x: 88, y: 92, meshCell: 5, parent: head.id });
  const eyeR = createImageLayer(doc, { name: 'Ojo der', assetId: 'B', asset: doc.assets.B, x: 102, y: 92, meshCell: 5, parent: head.id });
  [head, face, eyeL, eyeR].forEach((layer) => { doc = addLayer(doc, layer); });
  doc = setKeyframe(doc, head.id, 'rot', 0, -4, 'easeInOut');
  doc = setKeyframe(doc, head.id, 'rot', 12, 4, 'easeInOut');
  for (const eye of [eyeL, eyeR]) {
    doc = setKeyframe(doc, eye.id, 'op', 0, 1, 'hold');
    doc = setKeyframe(doc, eye.id, 'op', 16, 0.3, 'hold');
    doc = setKeyframe(doc, eye.id, 'sy', 0, 1, 'easeInOut');
    doc = setKeyframe(doc, eye.id, 'sy', 8, 0.2, 'easeInOut');
  }
  return { doc, head, face, eyeL, eyeR };
}
const sameLeaves = (a, b, label) => {
  const A = flattenItems(a), B = flattenItems(b);
  assert.equal(A.length, B.length, `${label}: cantidad de hojas`);
  A.forEach((item, i) => {
    assert.equal(item.assetId, B[i].assetId, `${label}: imagen ${i}`);
    item.positions.forEach((v, k) => close(v, B[i].positions[k], 1e-3, `${label}: posición ${i}/${k}`));
    item.alphas.forEach((v, k) => close(v, B[i].alphas[k], 1e-5, `${label}: alfa ${i}/${k}`));
  });
};

// ---- tiempo del nodo ----
{
  const doc = { fps: 24 };
  const def = { duration: 10, fps: 24 };
  const at = (clip, t, d = def, dc = doc) => nodeLocalTime(dc, { clip }, d, t);
  assert.equal(at({ loop: 'loop' }, 4), 4);
  assert.equal(at({ loop: 'loop' }, 12), 2, 'bucle');
  assert.equal(at({ loop: 'once' }, 12), 10, 'una vez mantiene el último cuadro');
  assert.equal(at({ loop: 'pingpong' }, 13), 7, 'ida y vuelta');
  assert.equal(at({ start: 5, loop: 'loop' }, 3), null, 'antes de arrancar se oculta');
  assert.equal(at({ start: 5, before: 'hold' }, 3), 0, 'o mantiene el primer cuadro');
  assert.equal(at({ start: 5 }, 7), 2);
  assert.equal(at({ length: 4, after: 'hide' }, 6), null, 'pasada la duración se oculta');
  assert.equal(at({ length: 4, after: 'hold', loop: 'once' }, 6), 4, 'o mantiene el último cuadro mostrado');
  assert.equal(at({ speed: 2 }, 3), 6, 'velocidad doble');
  assert.equal(at({ reverse: true, loop: 'once' }, 3), 7, 'reverso');
  assert.equal(at({ trimIn: 2, trimOut: 6, loop: 'loop' }, 5), 3, 'recorte: bucle dentro del tramo');
  assert.equal(at({ stepped: true, speed: 0.5 }, 3), 1, 'cuadros enteros');
  assert.equal(at({ loop: 'once' }, 6, { duration: 10, fps: 12 }), 3, 'fps propios: el nodo a 12 fps corre a mitad de velocidad');
  assert.equal(clipOf({}).loop, 'loop');
}

// ---- convertir capas en nodo no cambia lo que se ve ----
const { doc, head, face, eyeL, eyeR } = makeDoc();
let nodeDoc, nodeLayer;
{
  const result = nodeFromLayers(doc, [eyeL.id, eyeR.id], { name: 'Parpadeo' });
  nodeDoc = result.doc; nodeLayer = result.layer;
  assert.equal(result.warnings.length, 0);
  assert.equal(nodeDoc.layers.length, 3, 'las dos capas se reemplazan por una instancia');
  assert.equal(nodeLayer.parent, head.id, 'la instancia hereda el padre de las capas');
  assert.equal(nodeLayer.clip.loop, 'loop');
  const def = getNode(nodeDoc, nodeLayer.nodeId);
  assert.equal(def.name, 'Parpadeo');
  assert.equal(def.layers.length, 2);
  assert.ok(def.layers.every((layer) => layer.parent === null), 'dentro del nodo las capas quedan sin padre exterior');
  validateProject(nodeDoc);
  for (const t of [0, 3, 8, 11.5, 12, 16, 20, 23, 24]) sameLeaves(evaluateFrame(doc, t), evaluateFrame(nodeDoc, t), `t=${t}`);
}

// ---- con efectos, la instancia es un grupo y la opacidad se aplica al conjunto ----
{
  const [withFx, fx] = addFx(nodeDoc, nodeLayer.id, 'glow');
  const items = evaluateFrame(withFx, 4);
  const group = items.find(isGroup);
  assert.ok(group, 'un nodo con efectos genera un grupo');
  assert.equal(group.layerId, nodeLayer.id);
  assert.equal(group.fx[0].type, 'glow');
  assert.equal(group.fx[0].params.radius, 6);
  assert.equal(flattenItems(items).filter((item) => item.layerId === nodeLayer.id).length, 2, 'las hojas pertenecen a la instancia');
  const bounds = itemsBounds(items, nodeLayer.id);
  assert.ok(bounds && bounds.x1 > bounds.x0);
  // el efecto es animable con keyframes y con modificadores
  let animated = setKeyframe(withFx, nodeLayer.id, fxProp(fx.id, 'radius'), 0, 2, 'linear');
  animated = setKeyframe(animated, nodeLayer.id, fxProp(fx.id, 'radius'), 10, 12, 'linear');
  close(evaluateFrame(animated, 5).find(isGroup).fx[0].params.radius, 7, 1e-6, 'radio animado');
  const withWave = addModifier(updateLayer(withFx, nodeLayer.id, {}), nodeLayer.id, 'wave');
  const mod = getLayer(withWave, nodeLayer.id).modifiers[0];
  const waved = updateModifier(withWave, nodeLayer.id, mod.id, { prop: fxProp(fx.id, 'strength'), amp: 0.5, cycles: 1, phase: 0.25 });
  close(propValue(waved, getLayer(waved, nodeLayer.id), fxProp(fx.id, 'strength'), 0), 1.5, 1e-6, 'un modificador puede animar un efecto');
  // editar un efecto sin animar (sin Auto-key) cambia su valor de reposo
  const edited = editProp(withFx, nodeLayer.id, fxProp(fx.id, 'radius'), 0, 20, { autoKey: false });
  assert.equal(getLayer(edited, nodeLayer.id).fx[0].params.radius, 20);
  // límites del catálogo
  const crazy = editProp(withFx, nodeLayer.id, fxProp(fx.id, 'radius'), 0, 1e9, { autoKey: false });
  assert.equal(resolveFx(getLayer(crazy, nodeLayer.id), (prop) => propValue(crazy, getLayer(crazy, nodeLayer.id), prop, 0))[0].params.radius, 64, 'se limita al rango del catálogo');
  // desactivar, reordenar, quitar
  assert.equal(evaluateFrame(updateFx(withFx, nodeLayer.id, fx.id, { enabled: false }), 4).some(isGroup), false);
  const [two, fx2] = addFx(withFx, nodeLayer.id, 'blur');
  assert.deepEqual(getLayer(moveFx(two, nodeLayer.id, fx2.id, -1), nodeLayer.id).fx.map((item) => item.type), ['blur', 'glow']);
  const removed = removeFx(animated, nodeLayer.id, fx.id);
  assert.equal(getLayer(removed, nodeLayer.id).fx.length, 0);
  assert.equal(Object.keys(getLayer(removed, nodeLayer.id).tracks).filter((key) => key.startsWith('fx.')).length, 0, 'quitar un efecto borra sus pistas');
  // mezcla propia también agrupa
  const multiplied = updateLayer(nodeDoc, nodeLayer.id, { blend: 'multiply' });
  assert.equal(evaluateFrame(multiplied, 0).find(isGroup).blend, 'multiply');
  // fantasmas y transferencias
  const ghost = ghostItems(items, 0.5);
  assert.equal(ghost.find(isGroup).opacity, group.opacity * 0.5);
  const buffers = collectTransfers([...items, ...items]);
  assert.equal(new Set(buffers).size, buffers.length, 'sin buffers repetidos');
}

// ---- instancias: reutilizar, desfasar y hacer único ----
{
  const def = getNode(nodeDoc, nodeLayer.nodeId);
  const [two, second] = addNodeInstance(nodeDoc, def.id, { time: 6, parent: head.id });
  assert.equal(nodeUsage(two, def.id), 2);
  assert.equal(second.clip.start, 6);
  // la segunda instancia arranca 6 cuadros después: en t=6 está en su cuadro 0 y en t=0 no se ve
  assert.equal(nodeLocalTime(two, second, def, 0), null);
  assert.equal(nodeLocalTime(two, second, def, 6), 0);
  assert.equal(flattenItems(evaluateFrame(two, 0)).filter((item) => item.layerId === second.id).length, 0);
  const unique = makeInstanceUnique(two, second.id);
  assert.notEqual(getLayer(unique, second.id).nodeId, def.id);
  assert.equal(nodeUsage(unique, def.id), 1);
  assert.throws(() => deleteNode(unique, def.id), /se usa/);
  const emptied = { ...unique, layers: unique.layers.filter((layer) => layer.nodeId !== def.id) };
  assert.equal(getNode(deleteNode(emptied, def.id), def.id), null);
  const [copyDoc, copy] = duplicateNode(nodeDoc, def.id);
  assert.equal(copy.layers, def.layers, 'la copia comparte las capas inmutables');
  assert.ok(copy.name.includes('copia') && getNode(copyDoc, copy.id));
  const clipped = setClip(nodeDoc, nodeLayer.id, { speed: 1000, loop: 'nope', start: -5, length: 0, trimOut: 0 });
  const clip = getLayer(clipped, nodeLayer.id).clip;
  assert.equal(clip.speed, 20); assert.equal(clip.loop, 'loop'); assert.equal(clip.start, 0); assert.equal(clip.length, null); assert.equal(clip.trimOut, null);
  const named = updateNode(nodeDoc, def.id, { name: '  Ojos  ', duration: 12, fps: 12, loop: false });
  assert.deepEqual([getNode(named, def.id).name, getNode(named, def.id).duration, getNode(named, def.id).fps, getNode(named, def.id).loop], ['Ojos', 12, 12, false]);
}

// ---- anidación: un conjunto de nodos, sin ciclos ----
{
  let d = nodeDoc;
  const inner = nodeLayer.nodeId;
  let outerDef;
  [d, outerDef] = createNodeDefinition(d, { name: 'Cara completa' });
  assert.equal(canInstantiate(d, outerDef.id, inner), true);
  assert.equal(canInstantiate(d, inner, outerDef.id), true, 'todavía no hay referencia inversa');
  // dentro de «Cara completa» se instancia «Parpadeo»
  const view = scopedView(d, outerDef.id);
  const [viewWithInstance, instance] = addNodeInstance(view, inner, { containerId: outerDef.id, time: 2 });
  d = applyScopedDoc(d, outerDef.id, viewWithInstance);
  assert.equal(getNode(d, outerDef.id).layers.length, 1);
  assert.equal(nodeGraphDepth(d), 2);
  assert.equal(canInstantiate(d, inner, outerDef.id), false, 'el ciclo se impide');
  assert.throws(() => addNodeInstance(scopedView(d, inner), outerDef.id, { containerId: inner }), /sí mismo/);
  // la instancia exterior reproduce el conjunto
  d = addNodeInstance(d, outerDef.id, { time: 0 })[0];
  validateProject(d);
  const items = evaluateFrame(d, 3);
  assert.ok(flattenItems(items).length > 0, 'el nodo anidado se ve');
  assert.equal(nodeLocalTime(d, instance, getNode(d, inner), 1), null, 'la instancia interna arranca en el cuadro 2 del nodo contenedor');
  // cadena de 9 niveles: se rechaza al instanciar
  let chain = createDocument({ width: 50, height: 50, duration: 10 });
  const ids = [];
  for (let i = 0; i < 9; i += 1) { let def; [chain, def] = createNodeDefinition(chain, { name: `N${i}` }); ids.push(def.id); }
  for (let i = 0; i < 7; i += 1) chain = applyScopedDoc(chain, ids[i], addNodeInstance(scopedView(chain, ids[i]), ids[i + 1], { containerId: ids[i] })[0]);
  assert.equal(nodeGraphDepth(chain), 8);
  assert.throws(() => addNodeInstance(scopedView(chain, ids[7]), ids[8], { containerId: ids[7] }), /8 niveles/);
  validateProject(chain);
  const last = chain.nodes[ids[7]];
  chain = { ...chain, nodes: { ...chain.nodes, [ids[7]]: { ...last, layers: [{ ...createNodeLayer({ nodeId: ids[8] }), id: 'deep' }] } } };
  assert.equal(nodeGraphDepth(chain), 9);
  assert.throws(() => validateProject(chain), /8 niveles/);
  assert.equal(canInstantiate(createNodeDefinition(createDocument(), { name: 'x' })[0], null, 'nada'), false);
}

// ---- carpetas, padres distintos y referencias de «seguir» ----
{
  const { doc: base, head: h, face: f, eyeL: l, eyeR: r } = makeDoc();
  let d = base;
  let folder;
  [d, folder] = addFolder(d, 'Ojos');
  d = setLayerFolder(setLayerFolder(d, l.id, folder.id), r.id, folder.id);
  assert.deepEqual(layerIdsInFolder(d, folder.id).sort(), [l.id, r.id].sort());
  const converted = nodeFromLayers(d, layerIdsInFolder(d, folder.id), { name: 'Ojos' });
  assert.equal(getNode(converted.doc, converted.layer.nodeId).layers.every((layer) => layer.folder === null), true);
  // padres distintos: se rechaza
  assert.throws(() => nodeFromLayers(updateLayer(base, l.id, { parent: null }), [l.id, r.id]), /padres distintos/);
  // un modificador «seguir» que cruza el borde del nodo avisa
  let m = addModifier(base, l.id, 'follow');
  m = updateModifier(m, l.id, getLayer(m, l.id).modifiers[0].id, { source: h.id });
  assert.equal(nodeFromLayers(m, [l.id, r.id]).warnings.length, 1);
  void f;
}

// ---- guardar / cargar y validación ----
{
  const [withFx] = addFx(nodeDoc, nodeLayer.id, 'shadow');
  const back = loadProject(saveProject(withFx));
  assert.deepEqual(back.nodes, withFx.nodes);
  assert.deepEqual(getLayer(back, nodeLayer.id).fx, getLayer(withFx, nodeLayer.id).fx);
  sameLeaves(evaluateFrame(withFx, 5), evaluateFrame(back, 5), 'guardado');
  const broken = (patch) => { const copy = JSON.parse(JSON.stringify({ ...withFx, assets: {} })); patch(copy); copy.assets = withFx.assets; return copy; };
  assert.throws(() => validateProject(broken((c) => { c.layers.find((l) => l.kind === 'node').nodeId = 'inexistente'; }), false), /inexistente/);
  assert.throws(() => validateProject(broken((c) => { c.layers.find((l) => l.kind === 'node').fx[0].type = '__proto__'; }), false), /efectos/);
  assert.throws(() => validateProject(broken((c) => { c.layers.find((l) => l.kind === 'node').fx[0].params.dx = Infinity; }), false), /efectos/);
  assert.throws(() => validateProject(broken((c) => { c.layers.find((l) => l.kind === 'node').fx[0].color = 'rojo'; }), false), /efectos/);
  assert.throws(() => validateProject(broken((c) => { c.layers.find((l) => l.kind === 'node').clip.loop = 'rebote'; }), false), /reproducción/);
  assert.throws(() => validateProject(broken((c) => { Object.values(c.nodes)[0].duration = 0; }), false), /nodo inválido/);
  assert.throws(() => validateProject(broken((c) => { c.nodes = []; }), false), /nodos inválidos/);
  assert.throws(() => validateProject(broken((c) => { const def = Object.values(c.nodes)[0]; def.layers[0].parent = def.layers[0].id; }), false), /circular/);
  assert.throws(() => validateProject(broken((c) => { const def = Object.values(c.nodes)[0]; def.layers.push({ ...def.layers[0], kind: 'node', nodeId: def.id, id: 'self' }); }), false), /8 niveles/);
}

// ---- ámbito de edición en el Store ----
{
  const store = new Store(nodeDoc);
  const rootRef = store.doc;
  assert.equal(store.doc, store.rootDoc);
  assert.equal(store.enterNode('inexistente'), false);
  assert.equal(store.enterNode(nodeLayer.nodeId), true);
  const view = store.doc;
  assert.equal(view.layers.length, 2, 'dentro del nodo se ven sus capas');
  assert.equal(store.doc, view, 'la vista es estable entre lecturas');
  assert.equal(store.time, 0);
  // editar dentro del nodo: un keyframe nuevo en una capa interna llega a la definición, con historial único
  const inner = store.doc.layers[0];
  store.setTime(5);
  store.commit(editProp(store.doc, inner.id, 'tx', 5, 9, { autoKey: true }));
  assert.equal(store.dirty, true);
  assert.equal(getLayer(getNode(store.rootDoc, nodeLayer.nodeId) && { ...store.rootDoc, layers: getNode(store.rootDoc, nodeLayer.nodeId).layers }, inner.id).tracks.tx.length, 2);
  assert.equal(store.history.past.length, 1);
  // duración propia del nodo desde la vista
  store.commit({ ...store.doc, duration: 30 });
  assert.equal(getNode(store.rootDoc, nodeLayer.nodeId).duration, 30);
  assert.equal(store.rootDoc.duration, 24, 'el documento principal no cambia');
  // un commit idéntico no ensucia el historial
  const before = store.history.past.length;
  store.commit(store.doc);
  assert.equal(store.history.past.length, before);
  // salir, deshacer y rehacer
  assert.equal(store.exitNode(), true);
  assert.equal(store.doc, store.rootDoc);
  store.undo(); store.undo();
  assert.equal(store.rootDoc, nodeDoc, 'deshacer vuelve al documento anterior');
  store.redo();
  assert.notEqual(store.rootDoc, nodeDoc);
  // arrastre: begin + preview mantiene un solo paso de historial
  store.enterNode(nodeLayer.nodeId);
  store.begin();
  const steps = store.history.past.length;
  store.preview(editProp(store.doc, store.doc.layers[0].id, 'ty', 3, 4, { autoKey: true }));
  store.preview(editProp(store.doc, store.doc.layers[0].id, 'ty', 3, 6, { autoKey: true }));
  assert.equal(store.history.past.length, steps);
  assert.equal(getNode(store.rootDoc, nodeLayer.nodeId).layers[0].tracks.ty.find((key) => key.t === 3).v, 6);
  // crear un nodo estando dentro de otro (cambia `nodes` del documento real) y que no se pierda
  const created = createEmptyNode(store.doc, { name: 'Brillo', containerId: nodeLayer.nodeId });
  store.commit(created[0]);
  assert.ok(Object.values(store.rootDoc.nodes).some((def) => def.name === 'Brillo'), 'el nodo nuevo llega al documento real');
  assert.equal(getNode(store.rootDoc, nodeLayer.nodeId).layers.some((layer) => layer.kind === 'node'), true, 'y su instancia queda dentro del nodo editado');
  // deshacer el borrado del nodo que se edita saca del ámbito
  store.leaveAll();
  const withoutNode = new Store(doc);
  withoutNode.rootDoc = nodeDoc; withoutNode.enterNode(nodeLayer.nodeId);
  withoutNode.history.push(nodeDoc); withoutNode.restore(doc);
  assert.equal(withoutNode.scope, null, 'si el nodo desaparece se vuelve al documento principal');
  // reemplazar el documento sale del ámbito
  store.enterNode(nodeLayer.nodeId); store.replace(doc);
  assert.equal(store.scope, null);
  void rootRef;
}

console.log('nodes ok: tiempos, equivalencia visual, efectos, instancias, anidación, validación y ámbito');
