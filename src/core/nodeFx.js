// Catálogo de efectos y filtros de un nodo (fuente única para validación, inspector y renderizador). Puro, sin DOM.
// Un efecto de instancia es { id, type, enabled, color?, params: { clave: número } }. Los parámetros numéricos son animables:
// la propiedad de pista es `fx.<idEfecto>.<clave>` (igual que `pin.<id>.x`), así que los keyframes y los modificadores los alcanzan.

export const fxCatalog = {
  adjust: {
    label: 'Ajuste de color',
    hint: 'Brillo, contraste, saturación y tono de todo el nodo.',
    params: [
      { key: 'brightness', label: 'Brillo', min: -1, max: 1, step: 0.05, value: 0 },
      { key: 'contrast', label: 'Contraste', min: 0, max: 3, step: 0.05, value: 1 },
      { key: 'saturation', label: 'Saturación', min: 0, max: 3, step: 0.05, value: 1 },
      { key: 'hue', label: 'Tono °', min: -180, max: 180, step: 5, value: 0 },
    ],
  },
  tint: {
    label: 'Teñir',
    hint: 'Mezcla el color elegido con el nodo. Cantidad 1 = silueta de un solo color (destello de golpe).',
    color: '#ffffff',
    params: [{ key: 'amount', label: 'Cantidad', min: 0, max: 1, step: 0.05, value: 0.5 }],
  },
  blur: {
    label: 'Desenfoque',
    hint: 'Desenfoque gaussiano. El radio se mide en píxeles del documento.',
    params: [{ key: 'radius', label: 'Radio', min: 0, max: 64, step: 0.5, value: 4 }],
  },
  glow: {
    label: 'Resplandor',
    hint: 'Suma una versión desenfocada del nodo por encima: brillo suave.',
    params: [
      { key: 'radius', label: 'Radio', min: 0, max: 64, step: 0.5, value: 6 },
      { key: 'strength', label: 'Intensidad', min: 0, max: 4, step: 0.05, value: 1 },
    ],
  },
  shadow: {
    label: 'Sombra',
    hint: 'Sombra proyectada detrás del nodo.',
    color: '#000000',
    params: [
      { key: 'dx', label: 'Desplaz. X', min: -128, max: 128, step: 1, value: 4 },
      { key: 'dy', label: 'Desplaz. Y', min: -128, max: 128, step: 1, value: 4 },
      { key: 'blur', label: 'Desenfoque', min: 0, max: 64, step: 0.5, value: 4 },
      { key: 'opacity', label: 'Opacidad', min: 0, max: 1, step: 0.05, value: 0.6 },
    ],
  },
  outline: {
    label: 'Contorno',
    hint: 'Borde de color alrededor de la silueta del nodo (sticker).',
    color: '#ffffff',
    params: [
      { key: 'width', label: 'Grosor', min: 0, max: 32, step: 0.5, value: 2 },
      { key: 'opacity', label: 'Opacidad', min: 0, max: 1, step: 0.05, value: 1 },
    ],
  },
  pixelate: {
    label: 'Pixelar',
    hint: 'Mosaico retro: el tamaño de cada bloque se mide en píxeles del documento.',
    params: [{ key: 'size', label: 'Bloque', min: 1, max: 128, step: 1, value: 4 }],
  },
};
export const fxTypes = Object.keys(fxCatalog);
export const maxFxPerNode = 16;
const hexColor = /^#[0-9a-f]{6}$/i;
export const isHexColor = (value) => typeof value === 'string' && hexColor.test(value);

export const fxProp = (fxId, key) => `fx.${fxId}.${key}`;
export function parseFxProp(prop) {
  const match = /^fx\.([^.]+)\.([^.]+)$/.exec(prop);
  return match ? { fxId: match[1], key: match[2] } : null;
}

export const clampParam = (type, key, value) => {
  const spec = fxCatalog[type]?.params.find((param) => param.key === key);
  if (!spec) return value;
  return Math.max(spec.min, Math.min(spec.max, value));
};

// Efecto nuevo con los valores por defecto del catálogo.
export function createFx(type, id) {
  const spec = fxCatalog[type];
  if (!spec) throw new Error(`Efecto desconocido: ${type}`);
  const fx = { id, type, enabled: true, params: Object.fromEntries(spec.params.map((param) => [param.key, param.value])) };
  if (spec.color) fx.color = spec.color;
  return fx;
}

// Valor de reposo (sin pista) de una propiedad `fx.<id>.<clave>` de la capa; null si la propiedad no es de un efecto.
export function readFxParam(layer, prop) {
  const parsed = parseFxProp(prop);
  if (!parsed) return null;
  const fx = layer.fx?.find((item) => item.id === parsed.fxId);
  return fx?.params?.[parsed.key] ?? 0;
}

// Capa nueva con el parámetro de reposo cambiado (inmutable).
export function writeFxParam(layer, prop, value) {
  const parsed = parseFxProp(prop);
  if (!parsed) return layer;
  return { ...layer, fx: (layer.fx ?? []).map((fx) => (fx.id === parsed.fxId ? { ...fx, params: { ...fx.params, [parsed.key]: value } } : fx)) };
}

// Efectos activos con sus parámetros evaluados en el cuadro (pista + modificadores) y limitados al rango del catálogo.
// `valueOf(prop)` entrega el valor animado de una propiedad.
export function resolveFx(layer, valueOf) {
  const out = [];
  for (const fx of layer.fx ?? []) {
    const spec = fxCatalog[fx.type];
    if (!spec || fx.enabled === false) continue;
    const params = {};
    for (const param of spec.params) params[param.key] = clampParam(fx.type, param.key, valueOf(fxProp(fx.id, param.key)));
    out.push({ type: fx.type, color: fx.color ?? spec.color ?? '#ffffff', params });
  }
  return out;
}

// Opciones (propiedad, rótulo) de los parámetros de efectos de una capa: para modificadores y filas de línea de tiempo.
export const fxPropOptions = (layer) => (layer.fx ?? []).flatMap((fx) => (fxCatalog[fx.type]?.params ?? []).map((param) => [fxProp(fx.id, param.key), `${fxCatalog[fx.type].label} · ${param.label}`]));
