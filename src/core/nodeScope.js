// Ámbito de edición: al «entrar» a un nodo, el editor trabaja sobre una vista del nodo con la forma de un documento
// (capas, duración, fps y bucle del nodo; mismas imágenes). Así el visor, la línea de tiempo, el inspector y el panel de
// capas funcionan igual dentro de un nodo. `applyScopedDoc` devuelve los cambios al documento real.
import { getNode } from './nodes.js';
import { nodeView } from './nodeEval.js';

const noFolders = Object.freeze([]);

// Documento visto desde el nodo `nodeId`; si no existe devuelve el documento tal cual.
export function scopedView(root, nodeId) {
  const def = getNode(root, nodeId);
  if (!def) return root;
  return { ...nodeView(root, def), folders: def.folders ?? noFolders };
}

// Documento real con los cambios hechos sobre la vista. Si nada cambió devuelve la misma referencia.
export function applyScopedDoc(root, nodeId, view) {
  const nodes = view.nodes ?? root.nodes;
  const def = getNode({ nodes }, nodeId);
  if (!def) return root;
  const sameDef = view.layers === def.layers && view.folders === (def.folders ?? noFolders) && view.duration === def.duration && view.fps === def.fps && view.loop === (def.loop !== false);
  const nextDef = sameDef ? def : { ...def, layers: view.layers, folders: view.folders ?? [], duration: view.duration, fps: view.fps, loop: view.loop };
  if (sameDef && nodes === root.nodes && view.assets === root.assets) return root;
  return { ...root, assets: view.assets, nodes: sameDef ? nodes : { ...nodes, [nodeId]: nextDef } };
}

export const scopeExists = (root, nodeId) => Boolean(getNode(root, nodeId));
