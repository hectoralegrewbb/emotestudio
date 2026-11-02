// Importación de ilustraciones por capas: PSD (Medibang, Krita, Photoshop) y ORA (OpenRaster: Krita, MyPaint, GIMP). Sin DOM.
// Resultado común: un árbol { width, height, children: [nodo] } con nodos { name, visible, opacity, blend, x, y, image?, children? },
// ordenado de ABAJO hacia ARRIBA. `buildDocFromTree` lo convierte en documento.
import { readPsd } from '../../vendor/psd.js';
import { ensurePsdCanvas } from './psdCanvas.js';
import { unzipSync } from '../../vendor/fflate.js';
import { createDocument, createImageLayer, createNullLayer, addLayer, newId } from '../core/docModel.js';

const blendMap = { multiply: 'multiply', screen: 'screen', 'linear dodge': 'add', 'svg:multiply': 'multiply', 'svg:screen': 'screen', 'svg:plus': 'add', 'svg:src-over': 'normal', normal: 'normal', 'pass through': 'normal' };
const normalizeBlend = (mode) => blendMap[String(mode ?? 'normal').toLowerCase()] ?? 'normal';

const toImage = (source) => (source?.data ? { data: source.data instanceof Uint8ClampedArray ? source.data : new Uint8ClampedArray(source.data), width: source.width, height: source.height } : null);

// Multiplica el alfa de `image` (en x,y) por una máscara { x, y, image, fill } (fuera de la máscara vale `fill`: 0..255).
function applyMask(node, mask) {
  const { image } = node;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const mx = node.x + x - mask.x;
      const my = node.y + y - mask.y;
      let value = mask.fill;
      if (mx >= 0 && my >= 0 && mx < mask.image.width && my < mask.image.height) value = mask.image.data[(my * mask.image.width + mx) * 4];
      const i = (y * image.width + x) * 4 + 3;
      image.data[i] = (image.data[i] * value) / 255;
    }
  }
}

// «Recorte» (clipping mask): el alfa de la capa se limita al alfa de la capa base de abajo.
function clipTo(node, base) {
  const { image } = node;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const bx = node.x + x - base.x;
      const by = node.y + y - base.y;
      let value = 0;
      if (bx >= 0 && by >= 0 && bx < base.image.width && by < base.image.height) value = base.image.data[(by * base.image.width + bx) * 4 + 3];
      const i = (y * image.width + x) * 4 + 3;
      image.data[i] = (image.data[i] * value) / 255;
    }
  }
}

function psdNode(layer) {
  const node = { name: layer.name ?? 'Capa', visible: !layer.hidden, opacity: layer.opacity ?? 1, blend: normalizeBlend(layer.blendMode), x: layer.left ?? 0, y: layer.top ?? 0, clipping: Boolean(layer.clipping) };
  if (layer.children) {
    node.children = [];
    let base = null;
    layer.children.forEach((child) => {
      const childNode = psdNode(child);
      if (childNode.clipping && base?.image && childNode.image) clipTo(childNode, base);
      else if (!childNode.clipping && childNode.image) base = childNode;
      node.children.push(childNode);
    });
    return node;
  }
  node.image = toImage(layer.imageData);
  if (node.image && layer.mask?.imageData && !layer.mask.disabled) {
    applyMask(node, { x: layer.mask.left ?? 0, y: layer.mask.top ?? 0, image: toImage(layer.mask.imageData), fill: layer.mask.defaultColor ?? 0 });
  }
  return node;
}

export function importPsd(buffer) {
  ensurePsdCanvas();
  const psd = readPsd(buffer, { useImageData: true, skipThumbnail: true, skipCompositeImageData: true });
  const root = psdNode({ name: 'root', children: psd.children ?? [] });
  return { width: psd.width, height: psd.height, children: root.children };
}

// ---- ORA ----
const attr = (tag, name) => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];
const unescapeXml = (text) => text.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

// `decode(bytes) → { data, width, height }` (síncrono o promesa): en el navegador usa createImageBitmap, en pruebas decodePng.
export async function importOra(bytes, decode) {
  const files = unzipSync(bytes);
  const stack = files['stack.xml'];
  if (!stack) throw new Error('El archivo ORA no tiene stack.xml');
  const xml = new TextDecoder().decode(stack);
  const imageTag = xml.match(/<image\b[^>]*>/)?.[0] ?? '';
  const width = Number(attr(imageTag, 'w'));
  const height = Number(attr(imageTag, 'h'));
  // recorrido de etiquetas: <stack> abre grupo, </stack> lo cierra, <layer/> es una hoja
  const roots = { children: [] };
  const open = [roots];
  const tags = xml.match(/<\/?(?:stack|layer)\b[^>]*>/g) ?? [];
  const pending = [];
  let sawRoot = false;
  for (const tag of tags) {
    const top = open[open.length - 1];
    if (tag.startsWith('</stack')) { if (open.length > 1) open.pop(); continue; }
    if (tag.startsWith('<stack') && !sawRoot) { sawRoot = true; open.push(roots); continue; } // la pila raíz es el contenedor, no un grupo
    const common = { name: unescapeXml(attr(tag, 'name') ?? 'Capa'), visible: attr(tag, 'visibility') !== 'hidden', opacity: Number(attr(tag, 'opacity') ?? 1), blend: normalizeBlend(attr(tag, 'composite-op')), x: Number(attr(tag, 'x') ?? 0), y: Number(attr(tag, 'y') ?? 0) };
    if (tag.startsWith('<stack')) {
      const group = { ...common, children: [] };
      top.children.push(group);
      if (!tag.endsWith('/>')) open.push(group);
    } else {
      const node = { ...common };
      top.children.push(node);
      const src = attr(tag, 'src');
      if (src && files[src]) pending.push([node, files[src]]);
    }
  }
  for (const [node, data] of pending) node.image = toImage(await decode(data));
  // ORA lista de arriba hacia abajo: damos vuelta todo el árbol
  const flip = (list) => { list.reverse(); list.forEach((node) => node.children && flip(node.children)); };
  flip(roots.children);
  return { width, height, children: roots.children };
}

// Recorta el alfa vacío: devuelve { image, dx, dy } o null si la capa está totalmente transparente.
export function trimImage(image, threshold = 0) {
  const { data, width, height } = image;
  let x0 = width; let y0 = height; let x1 = -1; let y1 = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > threshold) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
  }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  if (w === width && h === height) return { image, dx: 0, dy: 0 };
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) out.set(data.subarray(((y0 + y) * width + x0) * 4, ((y0 + y) * width + x0 + w) * 4), y * w * 4);
  return { image: { data: out, width: w, height: h }, dx: x0, dy: y0 };
}

// Árbol importado → documento. Los grupos pasan a ser capas «nulas» (controles) padres de sus hijos. Capas vacías se omiten.
export function buildDocFromTree(tree, { name = 'Emote', meshCell = 16, fps = 24, duration = 48 } = {}) {
  let doc = createDocument({ name, width: tree.width, height: tree.height, fps, duration });
  const visit = (nodes, parent) => {
    nodes.forEach((node) => {
      if (node.children) {
        const group = { ...createNullLayer({ name: node.name, parent }), visible: node.visible };
        doc = addLayer(doc, group);
        const before = doc.layers.length;
        visit(node.children, group.id);
        // pivote del grupo: centro del contenido
        const kids = doc.layers.slice(before - 1 + 1).filter((layer) => layer.kind === 'image');
        if (kids.length) {
          const x0 = Math.min(...kids.map((k) => k.x)); const y0 = Math.min(...kids.map((k) => k.y));
          const x1 = Math.max(...kids.map((k) => k.x + k.w)); const y1 = Math.max(...kids.map((k) => k.y + k.h));
          doc = { ...doc, layers: doc.layers.map((layer) => (layer.id === group.id ? { ...layer, pivot: [(x0 + x1) / 2, (y0 + y1) / 2], x: (x0 + x1) / 2, y: (y0 + y1) / 2 } : layer)) };
        }
        return;
      }
      if (!node.image) return;
      const trimmed = trimImage(node.image);
      if (!trimmed) return;
      const assetId = newId('A');
      doc.assets[assetId] = trimmed.image;
      const layer = createImageLayer(doc, { name: node.name, assetId, asset: trimmed.image, x: node.x + trimmed.dx, y: node.y + trimmed.dy, meshCell, parent, visible: node.visible, opacity: node.opacity });
      layer.blend = node.blend;
      doc = addLayer(doc, layer);
    });
  };
  visit(tree.children, null);
  return doc;
}
