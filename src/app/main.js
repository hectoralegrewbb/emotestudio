// Punto de entrada: arma el estado, los paneles y las operaciones de archivo, reproducción y exportación.
import { Store } from './store.js';
import { createDemoDocument, createNodesDemoDocument } from './demo.js';
import { addLayer, createDocument, createEmitterLayer, createImageLayer, isLocked, newId } from '../core/docModel.js';
import { evaluateFrame } from '../core/pose.js';
import { buildDocFromTree, importOra, importPsd, trimImage } from '../io/importers.js';
import { separateRegions, extractRegion } from '../core/segment.js';
import { loadProject, saveProject, validateProject } from '../io/project.js';
import { exportAnimation, exportPlan } from '../io/exporter.js';
import { GlRenderer } from '../render/glRenderer.js';
import { Viewport, isTyping, tools } from '../ui/viewport.js';
import { LayerPanel } from '../ui/layerPanel.js';
import { Inspector } from '../ui/inspector.js';
import { NodePanel } from '../ui/nodePanel.js';
import { ScopeBar } from '../ui/scopeBar.js';
import { Timeline } from '../ui/timeline.js';
import { openExportDialog } from '../ui/exportDialog.js';
import { makeSprite, spriteKinds } from '../ui/sprites.js';
import { download, el, rafScheduler, toast } from '../ui/dom.js';
import { readRecovery, writeRecovery, clearRecovery } from '../io/recovery.js';
import { openHelpDialog } from '../ui/helpDialog.js';

const $ = (id) => document.getElementById(id);
const isTouch = () => (navigator.maxTouchPoints || 0) > 0 || window.matchMedia('(pointer: coarse)').matches;
const defaultMeshCell = () => isTouch() ? 24 : 16;
$('helpBtn').addEventListener('click', openHelpDialog);
if ($('toggleLayers')) $('toggleLayers').addEventListener('click', () => { $('layers').classList.toggle('open'); $('inspector').classList.remove('open'); });
if ($('toggleInspector')) $('toggleInspector').addEventListener('click', () => { $('inspector').classList.toggle('open'); $('layers').classList.remove('open'); });

const store = new Store(createDocument({ name: 'Emote', width: 512, height: 512, fps: 24, duration: 48 }));

// ---------- decodificación de imágenes del navegador ----------
async function decodeImageBytes(bytes) {
  const bitmap = await createImageBitmap(new Blob([bytes]));
  if (bitmap.width > 8192 || bitmap.height > 8192 || bitmap.width * bitmap.height > 16777216) { bitmap.close(); throw new Error('Imagen demasiado grande: máximo 8192 px por lado y 16 megapíxeles.'); }
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width; canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0);
  const { data } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  const result = { data: new Uint8ClampedArray(data), width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return result;
}

// ---------- paneles ----------
const viewport = new Viewport(store, { host: $('viewport'), glCanvas: $('glCanvas'), overlay: $('overlay'), onChange: (kind, text) => { if (kind === 'hint') toast(text); } });
new LayerPanel($('layerList'), store);
new NodePanel($('nodeLibrary'), store);
new ScopeBar($('scopeBar'), store, { contextLabel: $('contextLabel') });
new Inspector($('inspector'), store);
const timeline = new Timeline($('timeline'), store, { onTogglePlay: () => togglePlay() });
void timeline;

const scheduleRender = rafScheduler(() => viewport.render());
store.on((topic) => { if (['doc', 'time', 'selection', 'tool', 'options', 'playing', 'scope'].includes(topic)) scheduleRender(); });

// ---------- barra de herramientas ----------
const hint = el('span', { class: 'muted', style: 'margin-left:8px;align-self:center;font-size:12px' });
function buildTools() {
  const bar = $('tools');
  bar.replaceChildren(...tools.map((tool) => el('button', { type: 'button', class: `btn${store.tool === tool.id ? ' active' : ''}`, title: `${tool.label} (${tool.key.toUpperCase()})`, onClick: () => store.setTool(tool.id) }, `${tool.label} · ${tool.key.toUpperCase()}`)), hint);
  hint.textContent = tools.find((tool) => tool.id === store.tool)?.hint ?? '';
  viewport.updateCursor();
}
store.on((topic) => { if (topic === 'tool') buildTools(); });
buildTools();

// ---------- archivo ----------
const baseName = (name) => name.replace(/\.[^.]+$/, '');
const ensureSaved = () => !store.dirty || window.confirm('Hay cambios sin guardar. ¿Descartarlos?');

let fileBusy = false;
function setFileBusy(busy) {
  fileBusy = busy;
  for (const id of ['newBtn', 'importBtn', 'addImageBtn', 'demoBtn', 'demoNodesBtn', 'openBtn', 'saveBtn', 'emitterSelect', 'recoverBtn']) $(id).disabled = busy;
  $('saveStatus').textContent = busy ? 'Leyendo archivo…' : store.dirty ? 'Cambios sin guardar' : 'Listo';
  $('viewport').setAttribute('aria-busy', String(busy));
  document.querySelector('.workspace').inert = busy;
  $('timeline').inert = busy;
  $('docName').disabled = busy;
}
function openPicker(accept, handler) {
  if (fileBusy) return;
  const input = $('fileInput');
  input.accept = accept;
  input.value = '';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    setFileBusy(true);
    try {
      if (file.size > 128 * 1024 * 1024) throw new Error('El archivo supera 128 MB. Reducí su tamaño e intentá de nuevo.');
      await handler(file);
    } catch (error) { toast(`No se pudo abrir «${file.name}»: ${error.message}`, true); }
    finally { setFileBusy(false); }
  };
  input.click();
}

async function importLayered(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'mdp') { toast('Medibang: guardá como PSD (Archivo → Guardar como / Exportar → PSD) y abrí ese archivo.', true); return; }
  if (!ensureSaved()) return;
  const bytes = new Uint8Array(await file.arrayBuffer());
  toast('Importando capas…');
  await new Promise((resolve) => setTimeout(resolve, 30));
  let tree;
  if (ext === 'ora') tree = await importOra(bytes, decodeImageBytes);
  else if (ext === 'psd' || ext === 'psb') tree = importPsd(bytes);
  else if (ext === 'kra') { toast('Krita: exportá como ORA (Archivo → Exportar → OpenRaster) o PSD y abrí ese archivo.', true); return; }
  else { // imagen suelta: documento nuevo con una capa
    const asset = await decodeImageBytes(bytes);
    tree = { width: asset.width, height: asset.height, children: [{ name: baseName(file.name), visible: true, opacity: 1, blend: 'normal', x: 0, y: 0, image: asset }] };
  }
  let doc = buildDocFromTree(tree, { name: baseName(file.name), meshCell: defaultMeshCell() });
  if (!doc.layers.length) throw new Error('no se encontraron capas con píxeles');
  // Imagen plana: ofrecer separación automática
  if (tree.children?.length === 1 && tree.children[0].image && window.confirm('¿Separar regiones de color automáticamente?\n(después podés refinar con la herramienta Varita)')) {
    const asset = tree.children[0].image;
    const regs = separateRegions(asset.data, asset.width, asset.height, store.options.wandTolerance ?? 25, 64);
    if (regs.length > 1) {
      doc = { ...doc, layers: [], assets: {} };
      const residual = new Uint8ClampedArray(asset.data);
      regs.slice(0, 16).forEach((reg, i) => {
        for (let p = 0; p < reg.mask.length; p++) if (reg.mask[p]) residual.fill(0, p * 4, p * 4 + 4);
        const ex = extractRegion(asset.data, asset.width, asset.height, reg);
        const aid = newId('A');
        doc.assets[aid] = { data: ex.data, width: ex.width, height: ex.height };
        const lyr = createImageLayer(doc, { name: `Parte ${i + 1}`, assetId: aid, asset: doc.assets[aid], x: ex.offsetX, y: ex.offsetY });
        doc = addLayer(doc, lyr);
      });
      const rest = trimImage({ ...asset, data: residual }, 0);
      if (rest) {
        const aid = newId('A');
        doc.assets[aid] = rest.image;
        doc = addLayer(doc, createImageLayer(doc, { name: 'Detalles restantes', assetId: aid, asset: rest.image, x: rest.dx, y: rest.dy, meshCell: defaultMeshCell() }));
      }
      toast(`Separadas ${Math.min(regs.length, 16)} regiones; se conservaron los detalles restantes`);
    } else {
      toast('No se encontraron regiones separables (probá con más tolerancia o usá la Varita)');
    }
  }
  validateProject(doc);
  store.replace(doc);
  viewport.fitted = false;
  viewport.fit();
  toast(`${doc.layers.filter((l) => l.kind === 'image').length} capas importadas (${doc.width}×${doc.height})`);
}

async function addImageLayer(file) {
  const asset = await decodeImageBytes(new Uint8Array(await file.arrayBuffer()));
  const trimmed = trimImage(asset);
  if (!trimmed) throw new Error('la imagen está vacía');
  let doc = store.doc;
  if (!doc.layers.length) doc = { ...doc, width: asset.width, height: asset.height };
  const assetId = newId('A');
  doc = { ...doc, assets: { ...doc.assets, [assetId]: trimmed.image } };
  const layer = createImageLayer(doc, { name: baseName(file.name), assetId, asset: trimmed.image, meshCell: defaultMeshCell(), x: trimmed.dx + Math.max(0, (doc.width - asset.width) / 2), y: trimmed.dy + Math.max(0, (doc.height - asset.height) / 2) });
  validateProject(addLayer(doc, layer));
  store.commit(addLayer(doc, layer));
  store.select(layer.id);
  if (store.doc.layers.length === 1) { viewport.fitted = false; viewport.fit(); }
}

function addEmitter(kind) {
  const assetId = newId('A');
  const doc = { ...store.doc, assets: { ...store.doc.assets, [assetId]: makeSprite(kind) } };
  const label = spriteKinds.find(([id]) => id === kind)?.[1] ?? 'Partículas';
  const layer = createEmitterLayer({ name: label, assetId, asset: doc.assets[assetId], x: doc.width / 2, y: doc.height / 3 });
  layer.emitter = { ...layer.emitter, size0: doc.width / 900, size1: doc.width / 600, speed: doc.width / 200, radius: doc.width / 25, life: Math.min(30, doc.duration) };
  validateProject(addLayer(doc, layer));
  store.commit(addLayer(doc, layer));
  store.select(layer.id);
}

spriteKinds.forEach(([id, label]) => $('emitterSelect').append(el('option', { value: id, text: label })));
$('emitterSelect').addEventListener('change', (e) => { if (e.target.value) addEmitter(e.target.value); e.target.value = ''; });
$('importBtn').addEventListener('click', () => openPicker('.psd,.psb,.ora,.png,.jpg,.jpeg,.webp,.kra,.mdp', importLayered));
$('welcomeImport').addEventListener('click', () => $('importBtn').click());
$('addImageBtn').addEventListener('click', () => openPicker('image/png,image/jpeg,image/webp', addImageLayer));
$('newBtn').addEventListener('click', () => { if (ensureSaved()) { store.replace(createDocument({ name: 'Emote', width: 512, height: 512 })); viewport.fitted = false; viewport.fit(); } });
const loadDemo = () => { if (!ensureSaved()) return; store.replace(createDemoDocument()); viewport.fitted = false; viewport.fit(); store.select(null); };
$('demoBtn').addEventListener('click', loadDemo);
$('welcomeDemo').addEventListener('click', loadDemo);
$('demoNodesBtn').addEventListener('click', () => { if (!ensureSaved()) return; store.replace(createNodesDemoDocument()); viewport.fitted = false; viewport.fit(); store.select(null); });
$('openBtn').addEventListener('click', () => openPicker('.emote,.zip', async (file) => {
  if (!ensureSaved()) return;
  store.replace(loadProject(new Uint8Array(await file.arrayBuffer())));
  viewport.fitted = false; viewport.fit();
  toast(`Proyecto «${store.doc.name}» abierto`);
}));
function saveFile() {
  try {
    const name = (store.rootDoc.name || 'emote').replace(/[^\w.-]+/g, '_');
    download(saveProject(store.rootDoc), `${name}.emote`, 'application/zip');
    store.markSaved();
    toast(`Guardado ${name}.emote`);
  } catch (error) { toast(`No se pudo guardar: ${error.message}. Reintentá guardar el proyecto.`, true); }
}
$('saveBtn').addEventListener('click', saveFile);
$('undoBtn').addEventListener('click', () => store.undo());
$('redoBtn').addEventListener('click', () => store.redo());
$('docName').addEventListener('change', (e) => { if (!store.scope) store.commit({ ...store.doc, name: e.target.value || 'Emote' }); });

// ---------- vista ----------
function setBackground(value, custom = false) {
  const host = $('viewport');
  const isChecker = value === 'checker';
  host.classList.toggle('checker', isChecker);
  host.style.background = isChecker ? '' : value;
  $('bgSelect').value = isChecker || [...$('bgSelect').options].some((o) => o.value === value && o.value !== 'custom') ? value : 'custom';
  if (!isChecker && /^#[0-9a-f]{6}$/i.test(value)) $('bgColor').value = value;
  void custom;
  try { localStorage.setItem('emotestudio.bg', value); } catch { /* sin almacenamiento */ }
}
$('bgSelect').addEventListener('change', (e) => setBackground(e.target.value === 'custom' ? $('bgColor').value : e.target.value));
$('bgColor').addEventListener('input', (e) => setBackground(e.target.value, true));
try { const saved = localStorage.getItem('emotestudio.bg'); if (saved) setBackground(saved); } catch { /* sin almacenamiento */ }
$('wireCheck').addEventListener('change', (e) => store.setOption('wire', e.target.checked));
$('frameCheck').addEventListener('change', (e) => store.setOption('frame', e.target.checked));
$('onionCheck').addEventListener('change', (e) => store.setOption('onion', e.target.checked));
$('contextCheck').addEventListener('change', (e) => store.setOption('context', e.target.checked));
$('fitBtn').addEventListener('click', () => viewport.fit());

function syncChrome() {
  const doc = store.doc;
  $('undoBtn').disabled = fileBusy || !store.history.canUndo;
  $('redoBtn').disabled = fileBusy || !store.history.canRedo;
  $('docName').disabled = fileBusy || Boolean(store.scope);
  if (document.activeElement !== $('docName')) $('docName').value = store.scope ? `Nodo: ${doc.name}` : doc.name;
  $('saveBtn').textContent = store.dirty ? 'Guardar cambios •' : 'Guardar proyecto';
  $('docInfo').textContent = `${doc.width}×${doc.height} · ${doc.layers.length} capas`;
  $('welcome').hidden = doc.layers.length > 0;
  $('zoomInfo').textContent = `${Math.round(viewport.view.scale * 100)} %`;
}
store.on((topic) => { if (topic === 'doc' || topic === 'selection' || topic === 'saved' || topic === 'scope') syncChrome(); if (topic === 'locked') toast('Esa capa está bloqueada 🔒: desbloqueala para editar sus keyframes.', true); });
viewport.onChange = (kind, text) => { if (kind === 'hint') toast(text); else syncChrome(); };
syncChrome();

// ---------- reproducción ----------
function togglePlay() {
  store.playing = !store.playing;
  if (store.playing && store.time >= store.doc.duration - 0.5) store.setTime(0);
  store.emit('playing');
}
let last = performance.now();
function tick(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (store.playing) {
    const { duration, loop, fps } = store.doc;
    let t = store.time + dt * fps;
    if (t >= duration) { if (loop) t %= duration; else { t = duration; store.playing = false; store.emit('playing'); } }
    store.time = t;
    store.emit('time');
  }
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);

// ---------- exportación ----------
let exportRenderer = null;
async function runExport(options) {
  const doc = store.doc;
  exportRenderer ??= new GlRenderer(document.createElement('canvas'));
  const { width, height } = exportPlan(doc, options);
  const ss = options.supersample ?? 2;
  const renderFrame = async (t) => {
    await new Promise((resolve) => setTimeout(resolve, 0)); // deja respirar a la interfaz (barra de progreso)
    return exportRenderer.renderFrame(doc, evaluateFrame(doc, t), width * ss, height * ss);
  };
  return exportAnimation(doc, renderFrame, { ...options, fps: doc.fps });
}
$('exportBtn').addEventListener('click', () => {
  if (!store.doc.layers.length) { toast('No hay nada para exportar todavía', true); return; }
  if (store.playing) { store.playing = false; store.emit('playing'); }
  openExportDialog({ doc: store.doc, currentFrame: Math.round(store.time), runExport });
});

// ---------- teclado ----------
window.addEventListener('keydown', (e) => {
  if (fileBusy || document.querySelector('.modal-overlay') || isTyping(e)) return;
  const key = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && key === 'z') { e.preventDefault(); if (e.shiftKey) store.redo(); else store.undo(); return; }
  if ((e.ctrlKey || e.metaKey) && key === 'y') { e.preventDefault(); store.redo(); return; }
  if ((e.ctrlKey || e.metaKey) && key === 's') { e.preventDefault(); saveFile(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Space' && e.target.tagName !== 'BUTTON') { e.preventDefault(); if (!e.repeat) togglePlay(); return; }
  if (key === 'arrowleft') { e.preventDefault(); store.setTime(Math.round(store.time) - 1); return; }
  if (key === 'arrowright') { e.preventDefault(); store.setTime(Math.round(store.time) + 1); return; }
  if (key === 'home') { store.setTime(0); return; }
  if (key === 'end') { store.setTime(store.doc.duration); return; }
  const tool = tools.find((item) => item.key === key);
  if (tool) store.setTool(tool.id);
});

// El foco visible se conserva para navegación con teclado.

window.addEventListener('beforeunload', (e) => { if (store.dirty) { e.preventDefault(); e.returnValue = ''; } });
window.emoteStudio = { isLocked, store, viewport, runExport, loadDemo, importLayered, decodeImageBytes };

// Copia local: no es un archivo descargado ni cambia el estado de cambios pendientes.
let recoveryReady = false, recoveryPending = false, recoveryTimer, recoveryWriting = false, recoveryAgain = false;
const recoveryStatus = (text) => { $('saveStatus').textContent = text; };
async function backup() {
  if (!recoveryReady || recoveryPending) return;
  if (recoveryWriting) { recoveryAgain = true; return; }
  recoveryWriting = true;
  const doc = store.rootDoc;
  recoveryStatus('Guardando copia local…');
  try { await writeRecovery(doc); recoveryStatus(store.rootDoc === doc ? 'Copia local actualizada' : 'Cambios pendientes de copia'); }
  catch { recoveryStatus('Sin copia local: descargá el proyecto'); }
  finally { recoveryWriting = false; if (recoveryAgain) { recoveryAgain = false; void backup(); } }
}
function scheduleBackup() {
  clearTimeout(recoveryTimer);
  recoveryTimer = setTimeout(backup, 1000);
}
store.on((topic) => { if (topic === 'doc') { recoveryStatus('Cambios pendientes de copia'); scheduleBackup(); } });
async function restoreRecovery() {
  if (fileBusy) return;
  setFileBusy(true);
  try {
    const entry = await readRecovery();
    if (!entry) { toast('Todavía no hay copia local. Editá o importá un proyecto para crearla.'); return; }
    const doc = validateProject(entry.doc);
    if (!ensureSaved()) return;
    recoveryPending = false; $('recoveryBanner').hidden = true;
    store.replace(doc); store.savedDoc = null; store.dirty = true; store.emit('doc');
    viewport.fitted = false; viewport.fit();
    toast('Proyecto recuperado. Descargá un archivo .emote para conservar una copia.');
  } catch (error) { toast(`No se pudo recuperar: ${error.message}. Abrí un archivo .emote o borrá la copia local.`, true); }
  finally { setFileBusy(false); }
}
$('recoverBtn').addEventListener('click', restoreRecovery);
$('restoreRecovery').addEventListener('click', restoreRecovery);
async function deleteRecovery() {
  clearTimeout(recoveryTimer);
  try {
    if (recoveryWriting) { toast('Esperá a que termine la copia local e intentá de nuevo.'); return; }
    await clearRecovery(); recoveryPending = false; $('recoveryBanner').hidden = true;
    recoveryStatus('Copia local eliminada'); toast('Copia local eliminada. Las próximas ediciones crearán una nueva.');
  } catch { toast('No se pudo borrar la copia local. Reintentá o borrá los datos del sitio desde el navegador.', true); }
}
$('deleteRecovery').addEventListener('click', deleteRecovery);
$('clearRecovery').addEventListener('click', deleteRecovery);
readRecovery().then((entry) => {
  recoveryPending = Boolean(entry);
  if (entry) { $('recoveryBanner').hidden = false; recoveryStatus('Hay una copia local para recuperar'); }
}).catch(() => recoveryStatus('Recuperación local no disponible: guardá el archivo')).finally(() => { recoveryReady = true; if (!recoveryPending && store.dirty) scheduleBackup(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { store.playing = false; store.emit('playing'); clearTimeout(recoveryTimer); if (store.dirty) void backup(); }
});
