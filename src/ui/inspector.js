// Inspector de la capa elegida: transformación con keyframes, pivote, malla, pines, jaula, partículas y modificadores (la parte «nodos»).
import {
  addModifier, addPin, deleteKeyframe, disableLattice, editProp, enableLattice, getLayer, isKeyed, latProp, pinProp, regenerateMesh,
  getFolders, isLocked, removeLayer, removeModifier, removePin, setKeyframe, setLayerFolder, setParent, trackValue, updateLayer, updateModifier,
} from '../core/docModel.js';
import { canParent } from '../core/skeleton.js';
import { applyPreset, presetList } from '../core/presets.js';
import { extractRegion } from '../core/segment.js';
import { createImageLayer, newId, addLayer } from '../core/docModel.js';
import { button, el, field, numberInput, rafScheduler, selectInput } from './dom.js';
import { fxPropOptions } from '../core/nodeFx.js';
import { nodeDefinitionSection, nodeInstanceSections } from './nodeInspector.js';

const transformRows = [
  ['tx', 'Posición X', { step: 1 }], ['ty', 'Posición Y', { step: 1 }], ['rot', 'Rotación °', { step: 1 }],
  ['sx', 'Escala X', { step: 0.05 }], ['sy', 'Escala Y', { step: 0.05 }], ['op', 'Opacidad', { step: 0.05, min: 0, max: 1 }],
];
const blends = [['normal', 'Normal'], ['multiply', 'Multiplicar'], ['screen', 'Trama (screen)'], ['add', 'Añadir (brillo)']];
const baseProps = [['tx', 'Posición X'], ['ty', 'Posición Y'], ['rot', 'Rotación'], ['sx', 'Escala X'], ['sy', 'Escala Y'], ['op', 'Opacidad']];
const emitterFields = [
  ['count', 'Cantidad por ciclo', 1], ['life', 'Vida (cuadros)', 1], ['angle', 'Dirección °', 1], ['spread', 'Apertura °', 1], ['speed', 'Velocidad', 0.1],
  ['speedVar', 'Variación veloc.', 0.05], ['gravity', 'Gravedad', 0.02], ['size0', 'Tamaño inicial', 0.05], ['size1', 'Tamaño final', 0.05],
  ['op0', 'Opacidad inicial', 0.05], ['op1', 'Opacidad final', 0.05], ['spin', 'Giro °/cuadro', 0.5], ['radius', 'Radio de origen', 1], ['seed', 'Semilla', 1], ['x', 'Origen X', 1], ['y', 'Origen Y', 1],
];

export class Inspector {
  constructor(root, store) {
    this.root = root;
    this.store = store;
    this.live = [];
    const schedule = rafScheduler(() => this.render());
    store.on((topic) => {
      if (topic === 'doc' || topic === 'selection' || topic === 'tool' || topic === 'wand') schedule();
      else if (topic === 'time') this.syncValues();
    });
    this.render();
  }

  get t() { return Math.round(this.store.time); }

  commit(doc) { this.store.commit(doc); }

  render() {
    const { store } = this;
    const layer = store.layer;
    const doc = store.doc;
    this.live = [];
    if (!layer) {
      this.root.replaceChildren(
        ...(store.scope ? nodeDefinitionSection(this) : [el('h3', { text: 'Documento' })]),
        ...(store.scope ? [] : [field('Ancho', numberInput(doc.width, (v) => this.commit({ ...doc, width: Math.max(8, Math.min(8192, Math.round(v))) }), { step: 1, digits: 0 })),
        field('Alto', numberInput(doc.height, (v) => this.commit({ ...doc, height: Math.max(8, Math.min(8192, Math.round(v))) }), { step: 1, digits: 0 }))]),
        el('p', { class: 'hint', text: 'Elegí una capa (en el panel izquierdo o con el clic en el visor) para animarla: transformación, pines, jaula y modificadores.' }),
      );
      return;
    }
    const locked = isLocked(doc, layer.id);
    const nodes = [
      field('Nombre', el('input', { value: layer.name, spellcheck: 'false', onChange: (e) => this.commit(updateLayer(store.doc, layer.id, { name: e.target.value || layer.name })) })),
      field('Padre', selectInput([['', '— ninguno —'], ...doc.layers.filter((other) => other.id !== layer.id && canParent(doc.layers, layer.id, other.id)).map((other) => [other.id, other.name])], layer.parent ?? '', (v) => this.commit(setParent(store.doc, layer.id, v || null)))),
    ];
    if (layer.kind !== 'null') nodes.push(field('Mezcla', selectInput(blends, layer.blend ?? 'normal', (v) => this.commit(updateLayer(store.doc, layer.id, { blend: v })))));
    nodes.push(el('h4', { text: 'Transformación' }),
      field('Preajuste', selectInput([['', 'Aplicar animación rápida…'], ...presetList], '', (v) => { if (v) this.commit(applyPreset(store.doc, layer.id, v)); })));
    transformRows.forEach(([prop, label, opts]) => nodes.push(this.propRow(layer, prop, label, opts)));
    nodes.push(
      field('Pivote X', numberInput(layer.pivot[0], (v) => this.commit(updateLayer(store.doc, layer.id, { pivot: [v, layer.pivot[1]] })), { step: 1 })),
      field('Pivote Y', numberInput(layer.pivot[1], (v) => this.commit(updateLayer(store.doc, layer.id, { pivot: [layer.pivot[0], v] })), { step: 1 })),
      el('div', { class: 'row' },
        layer.kind === 'image' ? button('Centrar pivote', () => this.commit(updateLayer(store.doc, layer.id, { pivot: [layer.x + layer.w / 2, layer.y + layer.h / 2] }))) : null,
        button('Borrar animación', () => this.commit(updateLayer(store.doc, layer.id, { tracks: {} })), { title: 'Quita todos los keyframes de esta capa' })),
    );
    if (layer.kind === 'image') nodes.push(...this.meshSection(layer));
    if (layer.kind === 'image' && (store.tool === 'wand' || store.wandRegion)) nodes.push(...this.wandSection(layer));
    if (layer.kind === 'emitter') nodes.push(...this.emitterSection(layer));
    if (layer.kind === 'node') nodes.push(...nodeInstanceSections(this, layer));
    nodes.push(...this.modifierSection(layer));
    nodes.push(el('h4', { text: 'Capa' }), el('div', { class: 'row' }, button('Eliminar capa', () => { this.commit(removeLayer(store.doc, layer.id)); store.fixSelection(); }, { cls: 'danger' })));
    const folders = getFolders(doc);
    const head = [
      el('h3', { text: `Capa · ${layer.kind === 'image' ? 'imagen' : layer.kind === 'null' ? 'vacía (control)' : layer.kind === 'node' ? 'nodo' : 'partículas'}` }),
      el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: Boolean(layer.locked), onChange: (e) => this.commit(updateLayer(store.doc, layer.id, { locked: e.target.checked })) }), ' 🔒 Bloquear esta capa'),
      field('Carpeta', selectInput([['', '— ninguna —'], ...folders.map((folder) => [folder.id, folder.name])], layer.folder ?? '', (v) => this.commit(setLayerFolder(store.doc, layer.id, v || null)))),
      locked ? el('div', { class: 'lock-banner', text: layer.locked ? '🔒 Capa bloqueada: no se puede editar ni elegir con el clic. Desmarcá «Bloquear» para volver a editarla.' : '🔒 Bloqueada por su carpeta. Desbloqueá la carpeta en el panel de capas para editarla.' }) : null,
    ];
    this.root.replaceChildren(...head.filter(Boolean), el('div', { class: locked ? 'locked-body' : '' }, ...nodes));
  }

  // Fila numérica con diamante de keyframe: ◆ = hay key en este cuadro, ◇ = pista animada, ◇ gris = sin animar.
  propRow(layer, prop, label, { step = 1, min, max } = {}) {
    const { store } = this;
    const t = this.t;
    const value = trackValue(store.doc, layer, prop, t);
    const input = numberInput(value, (v) => this.commit(editProp(store.doc, layer.id, prop, t, v, { autoKey: store.autoKey })), { step, min, max, digits: 3 });
    const keyed = isKeyed(layer, prop, t);
    const animated = Boolean(layer.tracks[prop]?.length);
    const diamond = el('span', {
      class: `key${keyed ? ' on' : animated ? ' anim' : ''}`, title: keyed ? 'Quitar keyframe de este cuadro' : 'Crear keyframe en este cuadro',
      text: keyed ? '◆' : '◇',
      onClick: () => {
        const current = this.store.layer;
        this.commit(keyed ? deleteKeyframe(store.doc, current.id, prop, t) : editProp(store.doc, current.id, prop, t, trackValue(store.doc, current, prop, t), { autoKey: true }));
      },
    });
    this.live.push({ prop, input, diamond, layerId: layer.id });
    return field(label, input, diamond);
  }

  // Al mover el tiempo solo se refrescan valores y diamantes (no se reconstruye el panel: no se pierde el foco).
  syncValues() {
    const layer = this.store.layer;
    if (!layer) return;
    const t = this.t;
    this.live.forEach(({ prop, input, diamond }) => {
      if (document.activeElement !== input) input.value = String(Math.round(trackValue(this.store.doc, layer, prop, t) * 1000) / 1000);
      const keyed = isKeyed(layer, prop, t);
      const animated = Boolean(layer.tracks[prop]?.length);
      diamond.className = `key${keyed ? ' on' : animated ? ' anim' : ''}`;
      diamond.textContent = keyed ? '◆' : '◇';
    });
  }

  meshSection(layer) {
    const { store } = this;
    const nodes = [el('h4', { text: 'Malla y deformación' }), el('p', { class: 'hint', text: `${layer.mesh.vertices.length / 2} vértices · ${layer.mesh.triangles.length / 3} triángulos (celda ${layer.meshCell ?? layer.mesh.cell} px)` })];
    let cell = layer.meshCell ?? layer.mesh.cell;
    nodes.push(field('Celda (px)', numberInput(cell, (v) => { cell = Math.max(4, Math.min(128, Math.round(v))); }, { step: 2, digits: 0 })),
      el('div', { class: 'row' }, button('Regenerar malla', () => this.commit(regenerateMesh(store.doc, layer.id, cell)), { title: 'Celda más chica = deformación más fina pero más pesada. Reinicia la jaula; los pines se conservan.' })));
    // pines
    nodes.push(el('h4', { text: `Pines (${layer.pins.length})` }),
      el('p', { class: 'hint', text: 'Herramienta Pines (N): clic sobre la malla agrega un ancla; arrastrá un pin para deformar. Los pines sin mover quedan fijos y sostienen la forma.' }),
      field('Modo', selectInput([['rigid', 'Rígido (conserva el tamaño)'], ['similarity', 'Similitud (admite estirar)']], layer.pinMode ?? 'rigid', (v) => this.commit(updateLayer(store.doc, layer.id, { pinMode: v })))),
      field('Localidad', numberInput(layer.pinAlpha ?? 1, (v) => this.commit(updateLayer(store.doc, layer.id, { pinAlpha: Math.max(0.3, Math.min(4, v)) })), { step: 0.1 })));
    layer.pins.forEach((pin, i) => nodes.push(el('div', { class: 'row' }, el('span', { text: `Pin ${i + 1}` }), el('span', { class: 'muted', text: layer.tracks[pinProp(pin.id, 'x')] ? 'animado' : 'ancla' }), el('span', { style: 'flex:1' }),
      button('✕', () => this.commit(removePin(store.doc, layer.id, pin.id)), { title: 'Quitar pin' }))));
    // jaula
    nodes.push(el('h4', { text: 'Jaula (lattice)' }));
    if (!layer.lattice) {
      let cols = 4; let rows = 4;
      nodes.push(el('p', { class: 'hint', text: 'Una grilla de nodos que deforma suave toda la capa: ideal para ojos, mejillas y flequillos.' }),
        field('Columnas', numberInput(cols, (v) => { cols = Math.max(1, Math.min(12, Math.round(v))); }, { digits: 0 })),
        field('Filas', numberInput(rows, (v) => { rows = Math.max(1, Math.min(12, Math.round(v))); }, { digits: 0 })),
        el('div', { class: 'row' }, button('Activar jaula', () => { this.commit(enableLattice(store.doc, layer.id, cols, rows)); store.setTool('lattice'); }, { cls: 'primary' })));
    } else {
      const keyedNodes = Object.keys(layer.tracks).filter((key) => key.startsWith('lat.')).length;
      nodes.push(el('p', { class: 'hint', text: `${layer.lattice.cols}×${layer.lattice.rows} celdas · ${keyedNodes ? 'con animación' : 'sin animar'}. Usá la herramienta Jaula (L) y arrastrá los nodos.` }),
        el('div', { class: 'row' }, button('Herramienta Jaula', () => store.setTool('lattice')),
          button('Poner a cero', () => this.commit(updateLayer(store.doc, layer.id, { tracks: Object.fromEntries(Object.entries(layer.tracks).filter(([key]) => !key.startsWith('lat.'))) }))),
          button('Quitar jaula', () => this.commit(disableLattice(store.doc, layer.id)))));
    }
    return nodes;
  }

  emitterSection(layer) {
    const { store } = this;
    return [el('h4', { text: 'Partículas' }), el('p', { class: 'hint', text: 'Las partículas forman un bucle perfecto: la cantidad se reparte en toda la duración. El origen se mueve con el padre.' }),
      ...emitterFields.map(([key, label, step]) => {
        const ranges = { count: [0, 1000], life: [1, store.doc.duration], spread: [0, 360], speedVar: [0, 1], op0: [0, 1], op1: [0, 1], radius: [0, 8192], size0: [0, 100], size1: [0, 100] };
        const [min, max] = ranges[key] || [-1000000, 1000000];
        return field(label, numberInput(layer.emitter[key], (v) => this.commit(updateLayer(store.doc, layer.id, { emitter: { ...layer.emitter, [key]: ['count', 'life', 'seed'].includes(key) ? Math.round(v) : v } })), { step, digits: 3, min, max }));
      })];
  }

  // Modificadores: comportamientos procedurales que se suman a la animación (onda, seguir con retraso).
  modifierSection(layer) {
    const { store } = this;
    const doc = store.doc;
    const propOptions = [...baseProps, ...(layer.kind === 'image' ? layer.pins.flatMap((pin, i) => [[pinProp(pin.id, 'x'), `Pin ${i + 1} X`], [pinProp(pin.id, 'y'), `Pin ${i + 1} Y`]]) : []), ...fxPropOptions(layer)];
    const nodes = [el('h4', { text: 'Modificadores (nodos)' }),
      el('p', { class: 'hint', text: 'Comportamientos que se suman a tus keyframes. Onda = balanceo periódico perfecto. Seguir = copia con retraso el movimiento de otra capa (pelo, antenas, colitas).' })];
    (layer.modifiers ?? []).forEach((mod) => {
      const set = (patch) => this.commit(updateModifier(store.doc, layer.id, mod.id, patch));
      const body = [
        field('Propiedad', selectInput(propOptions, mod.prop, (v) => set({ prop: v }))),
      ];
      if (mod.type === 'wave') {
        body.push(field('Amplitud', numberInput(mod.amp, (v) => set({ amp: v }), { step: 0.5 })), field('Ciclos / bucle', numberInput(mod.cycles, (v) => set({ cycles: Math.max(0, Math.round(v)) }), { digits: 0 })), field('Fase (0–1)', numberInput(mod.phase, (v) => set({ phase: v }), { step: 0.05 })));
      } else {
        body.push(
          field('Seguir a', selectInput([['', '— elegí una capa —'], ...doc.layers.filter((other) => other.id !== layer.id).map((other) => [other.id, other.name])], mod.source ?? '', (v) => set({ source: v || null }))),
          field('Su propiedad', selectInput(baseProps, mod.sourceProp, (v) => set({ sourceProp: v }))),
          field('Retraso (cuadros)', numberInput(mod.delay, (v) => set({ delay: v }), { step: 1 })),
          field('Ganancia', numberInput(mod.gain, (v) => set({ gain: v }), { step: 0.1 })));
      }
      nodes.push(el('div', { class: 'card' },
        el('div', { class: 'head' }, el('input', { type: 'checkbox', checked: mod.enabled !== false, onChange: (e) => set({ enabled: e.target.checked }) }), el('span', { class: 'grow', text: mod.type === 'wave' ? '∿ Onda' : '⤳ Seguir con retraso' }), button('✕', () => this.commit(removeModifier(store.doc, layer.id, mod.id)))),
        ...body));
    });
    nodes.push(el('div', { class: 'row' }, button('+ Onda', () => this.commit(addModifier(store.doc, layer.id, 'wave'))), button('+ Seguir', () => this.commit(addModifier(store.doc, layer.id, 'follow')))));
    return nodes;
  }

  wandSection(layer) {
    const { store } = this;
    const tol = store.options.wandTolerance ?? 25;
    const has = store.wandRegion && store.wandRegion.layerId === layer.id;
    return [
      el('h4', { text: 'Varita mágica' }),
      field('Tolerancia', el('input', {
        type: 'range', min: 0, max: 80, value: tol, step: 1,
        onInput: (e) => { store.setOption('wandTolerance', Number(e.target.value)); this.render(); },
      })),
      el('div', { class: 'muted', text: `Actual: ${tol} (0 = color exacto, 40+ une zonas cercanas)` }),
      has ? el('div', { class: 'row' },
        button('Extraer a nueva capa', () => this.extractWand(layer), { cls: 'primary' }),
        button('Limpiar selección', () => { store.wandRegion = null; store.emit('wand'); this.render(); }),
      ) : el('div', { class: 'muted', text: 'Clic con la herramienta Varita sobre la capa para seleccionar una región.' }),
    ];
  }

  extractWand(layer) {
    const { store } = this;
    const wr = store.wandRegion;
    if (!wr || wr.layerId !== layer.id) return;
    const asset = store.doc.assets[layer.assetId];
    if (!asset?.data) return;
    const extracted = extractRegion(asset.data, asset.width, asset.height, wr);
    const assetId = newId('A');
    const newAsset = { data: extracted.data, width: extracted.width, height: extracted.height };
    let doc = { ...store.doc, assets: { ...store.doc.assets, [assetId]: newAsset } };
    const newLayer = createImageLayer(doc, {
      name: layer.name + ' (parte)',
      assetId,
      asset: newAsset,
      x: layer.x + extracted.offsetX,
      y: layer.y + extracted.offsetY,
      parent: layer.parent,
    });
    doc = addLayer(doc, newLayer);
    store.wandRegion = null;
    store.commit(doc);
    store.select(newLayer.id);
  }

}

void getLayer; void addPin; void setKeyframe;
