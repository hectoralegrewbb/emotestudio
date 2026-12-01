// Secciones del inspector para nodos: reproducción de la instancia (tiempos), efectos animables y ajustes de la definición.
// Reutiliza la fila con diamante del inspector (`inspector.propRow`) para que los parámetros de efectos se animen como cualquier propiedad.
import { fxCatalog, fxProp, fxTypes, maxFxPerNode } from '../core/nodeFx.js';
import { clipOf, edgeModes, loopModes } from '../core/nodeTime.js';
import { addFx, getNode, makeInstanceUnique, moveFx, nodeUsage, removeFx, setClip, updateFx, updateNode } from '../core/nodes.js';
import { button, el, field, numberInput, selectInput, toast } from './dom.js';

const loopLabels = { loop: 'Repetir', once: 'Una vez', pingpong: 'Ida y vuelta' };
const edgeLabels = { hide: 'Ocultar', hold: 'Mantener' };

// Ajustes de la definición (se ven dentro del nodo, sin capa elegida): duración, fps y bucle propios.
export function nodeDefinitionSection(inspector) {
  const { store } = inspector;
  const def = store.scope ? getNode(store.rootDoc, store.scope) : null;
  if (!def) return [];
  const set = (patch) => inspector.commit(updateNode(store.doc, def.id, patch));
  return [
    el('h3', { text: `Nodo · ${def.name}` }),
    el('p', { class: 'hint', text: `Estás editando el interior del nodo. Se usa en ${nodeUsage(store.rootDoc, def.id)} lugar(es): lo que cambies se ve en todas sus instancias.` }),
    field('Nombre', el('input', { value: def.name, spellcheck: 'false', onChange: (e) => set({ name: e.target.value }) })),
    field('Duración (cuadros)', numberInput(store.doc.duration, (v) => set({ duration: Math.round(v) }), { step: 1, digits: 0, min: 1, max: 36000 })),
    field('Cuadros por segundo', numberInput(store.doc.fps, (v) => set({ fps: Math.round(v) }), { step: 1, digits: 0, min: 1, max: 120 })),
    field('Bucle propio', selectInput([['1', 'Sí'], ['0', 'No']], store.doc.loop ? '1' : '0', (v) => set({ loop: v === '1' }))),
  ];
}

// Secciones de una instancia de nodo seleccionada.
export function nodeInstanceSections(inspector, layer) {
  const { store } = inspector;
  const root = store.doc;
  const def = getNode(store.rootDoc, layer.nodeId);
  const clip = clipOf(layer);
  const setClipValue = (patch) => inspector.commit(setClip(store.doc, layer.id, patch));
  const optional = (value, fallback) => (value == null ? fallback : value);
  const nodes = [
    el('h4', { text: 'Nodo' }),
    el('p', { class: 'hint', text: def ? `«${def.name}» · ${def.duration} cuadros a ${def.fps} fps · usado en ${nodeUsage(store.rootDoc, def.id)} lugar(es).` : 'La definición de este nodo no existe.' }),
    el('div', { class: 'row' },
      button('Entrar a editar', () => store.enterNode(layer.nodeId), { cls: 'primary', title: 'Edita el interior (doble clic en el visor). Cambia todas las instancias.' }),
      button('Hacer único', () => { try { inspector.commit(makeInstanceUnique(store.doc, layer.id)); toast('Esta instancia ahora tiene su propia copia del nodo.'); } catch (error) { toast(error.message, true); } }, { title: 'Copia la definición solo para esta instancia: editarla ya no afecta a las demás.' })),
    el('h4', { text: 'Reproducción' }),
    field('Empieza en el cuadro', numberInput(clip.start, (v) => setClipValue({ start: Math.round(v) }), { step: 1, digits: 0 })),
    field('Dura (cuadros, 0 = sin fin)', numberInput(optional(clip.length, 0), (v) => setClipValue({ length: v > 0 ? Math.round(v) : null }), { step: 1, digits: 0, min: 0 })),
    field('Velocidad', numberInput(clip.speed, (v) => setClipValue({ speed: v }), { step: 0.1, digits: 2, min: 0.05, max: 20 })),
    field('Tramo: desde', numberInput(clip.trimIn, (v) => setClipValue({ trimIn: Math.round(v) }), { step: 1, digits: 0, min: 0 })),
    field('Tramo: hasta (0 = fin)', numberInput(optional(clip.trimOut, 0), (v) => setClipValue({ trimOut: v > 0 ? Math.round(v) : null }), { step: 1, digits: 0, min: 0 })),
    field('Al terminar el tramo', selectInput(loopModes.map((mode) => [mode, loopLabels[mode]]), clip.loop, (v) => setClipValue({ loop: v }))),
    field('Antes de empezar', selectInput(edgeModes.map((mode) => [mode, edgeLabels[mode]]), clip.before, (v) => setClipValue({ before: v }))),
    field('Después de terminar', selectInput(edgeModes.map((mode) => [mode, edgeLabels[mode]]), clip.after, (v) => setClipValue({ after: v }))),
    el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: clip.reverse, onChange: (e) => setClipValue({ reverse: e.target.checked }) }), ' Reproducir al revés'),
    el('label', { class: 'check', title: 'Cuadros enteros, sin interpolar entre ellos: estilo retro' }, el('input', { type: 'checkbox', checked: clip.stepped, onChange: (e) => setClipValue({ stepped: e.target.checked }) }), ' A saltos (cuadro a cuadro)'),
  ];
  nodes.push(...fxSection(inspector, layer, root));
  return nodes;
}

function fxSection(inspector, layer) {
  const { store } = inspector;
  const list = layer.fx ?? [];
  const nodes = [el('h4', { text: `Efectos y filtros (${list.length}/${maxFxPerNode})` }),
    el('p', { class: 'hint', text: 'Se aplican a todo el nodo, en orden de arriba hacia abajo. Cada parámetro tiene su diamante: podés animarlo con keyframes como cualquier otra propiedad.' })];
  list.forEach((fx, index) => {
    const spec = fxCatalog[fx.type];
    if (!spec) return;
    const body = spec.params.map((param) => inspector.propRow(layer, fxProp(fx.id, param.key), param.label, { step: param.step, min: param.min, max: param.max }));
    if (spec.color) body.unshift(field('Color', el('input', { type: 'color', value: fx.color ?? spec.color, onChange: (e) => inspector.commit(updateFx(store.doc, layer.id, fx.id, { color: e.target.value })) })));
    nodes.push(el('div', { class: 'card', title: spec.hint },
      el('div', { class: 'head' },
        el('input', { type: 'checkbox', checked: fx.enabled !== false, title: 'Activar / desactivar', onChange: (e) => inspector.commit(updateFx(store.doc, layer.id, fx.id, { enabled: e.target.checked })) }),
        el('span', { class: 'grow', text: spec.label }),
        el('span', { class: 'mini', title: 'Subir en el orden', text: '▲', onClick: () => inspector.commit(moveFx(store.doc, layer.id, fx.id, -1)) }),
        el('span', { class: 'mini', title: 'Bajar en el orden', text: '▼', onClick: () => inspector.commit(moveFx(store.doc, layer.id, fx.id, 1)) }),
        button('✕', () => inspector.commit(removeFx(store.doc, layer.id, fx.id)), { title: 'Quitar efecto (y sus keyframes)' })),
      ...body));
    void index;
  });
  const add = (type) => {
    if (!type) return;
    try { const [doc] = addFx(store.doc, layer.id, type); inspector.commit(doc); } catch (error) { toast(error.message, true); }
  };
  nodes.push(field('Agregar', selectInput([['', '+ Agregar efecto…'], ...fxTypes.map((type) => [type, fxCatalog[type].label])], '', add)));
  return nodes;
}
