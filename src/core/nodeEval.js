// Evaluación de la instancia de un nodo: evalúa el contenido del nodo en su cuadro propio y lo lleva al espacio de la
// composición que lo contiene. Recibe `evaluate` y `propValue` por parámetro para no depender de pose.js (sin ciclos).
import { resolveFx } from './nodeFx.js';
import { nodeLocalTime } from './nodeTime.js';
import { transformItems } from './frameItems.js';

export const maxNodeDepth = 8;

// Vista del nodo como si fuera un documento: mismas imágenes y medidas, sus propias capas, duración, fps y bucle.
export const nodeView = (doc, def) => ({ ...doc, name: def.name, layers: def.layers, folders: def.folders ?? [], duration: def.duration, fps: def.fps, loop: def.loop !== false });

const clamp01 = (value) => Math.max(0, Math.min(1, value));

// `world` = { matrix, opacity } de la instancia (incluye su cadena de padres). Devuelve elementos de dibujo en espacio de la composición.
export function evaluateNodeLayer({ doc, layer, t, world, depth, evaluate, propValue }) {
  if (depth >= maxNodeDepth) return [];
  const def = doc.nodes?.[layer.nodeId];
  if (!def) return [];
  const local = nodeLocalTime(doc, layer, def, t);
  if (local === null) return [];
  const inner = evaluate(nodeView(doc, def), local, depth + 1);
  if (!inner.length) return [];
  const fx = resolveFx(layer, (prop) => propValue(doc, layer, prop, t));
  const blend = layer.blend ?? 'normal';
  const grouped = fx.length > 0 || blend !== 'normal';
  // Sin efectos ni mezcla propia el nodo se comporta como un grupo normal: la opacidad se multiplica en cada hoja.
  if (!grouped) return transformItems(inner, world.matrix, world.opacity, layer.id);
  return [{ group: true, layerId: layer.id, blend, opacity: clamp01(world.opacity), fx, items: transformItems(inner, world.matrix, 1, layer.id) }];
}
