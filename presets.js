// Preajustes de animación para una capa: escriben keyframes en bucle perfecto (el primer valor se repite al cerrar el ciclo). Puro.
import { setKeyframe } from './docModel.js';

const put = (doc, id, prop, t, value, easing) => setKeyframe(doc, id, prop, t, value, easing);

// Cada preajuste recibe (doc, layer, { D, h, w }) con D = duración en cuadros, y devuelve un documento nuevo.
export const presets = {
  latido: {
    label: 'Latido (escala)',
    apply: (doc, layer, { D }) => {
      let d = doc;
      [[0, 1], [D * 0.18, 1.14], [D * 0.34, 1], [D * 0.5, 1.1], [D * 0.68, 1]].forEach(([t, v]) => { d = put(put(d, layer.id, 'sx', t, v, 'easeInOut'), layer.id, 'sy', t, v, 'easeInOut'); });
      return d;
    },
  },
  rebote: {
    label: 'Rebote (salto)',
    apply: (doc, layer, { D, h }) => {
      let d = doc;
      [[0, 0, 'easeOut'], [D * 0.25, -h * 0.07, 'easeIn'], [D * 0.5, 0, 'overshoot'], [D * 0.75, -h * 0.03, 'easeIn']].forEach(([t, v, e]) => { d = put(d, layer.id, 'ty', t, v, e); });
      return put(put(put(d, layer.id, 'sy', 0, 1, 'easeInOut'), layer.id, 'sy', D * 0.5, 0.94, 'easeInOut'), layer.id, 'sy', D * 0.58, 1, 'easeInOut');
    },
  },
  balanceo: {
    label: 'Balanceo (rotación)',
    apply: (doc, layer, { D }) => {
      let d = doc;
      [[0, 0], [D * 0.25, 7], [D * 0.5, 0], [D * 0.75, -7]].forEach(([t, v]) => { d = put(d, layer.id, 'rot', t, v, 'easeInOut'); });
      return d;
    },
  },
  flotar: {
    label: 'Flotar (sube y baja)',
    apply: (doc, layer, { D, h }) => {
      let d = doc;
      [[0, 0], [D * 0.5, -h * 0.025]].forEach(([t, v]) => { d = put(d, layer.id, 'ty', t, v, 'easeInOut'); });
      return d;
    },
  },
  sacudida: {
    label: 'Sacudida (vibrar)',
    apply: (doc, layer, { D, w }) => {
      let d = doc;
      const steps = Math.max(4, Math.min(16, Math.floor(D / 3)));
      for (let i = 0; i < steps; i += 1) d = put(d, layer.id, 'tx', (i / steps) * D, i % 2 === 0 ? 0 : (i % 4 === 1 ? 1 : -1) * w * 0.012, 'linear');
      return d;
    },
  },
  parpadeo: {
    label: 'Parpadeo (opacidad)',
    apply: (doc, layer, { D }) => {
      let d = doc;
      [[0, 1], [D * 0.6, 1], [D * 0.65, 0], [D * 0.7, 1]].forEach(([t, v]) => { d = put(d, layer.id, 'op', t, v, 'hold'); });
      return d;
    },
  },
  latidoOpacidad: {
    label: 'Pulso de brillo (opacidad)',
    apply: (doc, layer, { D }) => {
      let d = doc;
      [[0, 1], [D * 0.5, 0.45]].forEach(([t, v]) => { d = put(d, layer.id, 'op', t, v, 'easeInOut'); });
      return d;
    },
  },
};

export const presetList = Object.entries(presets).map(([id, preset]) => [id, preset.label]);

export function applyPreset(doc, layerId, presetId) {
  const layer = doc.layers.find((item) => item.id === layerId);
  const preset = presets[presetId];
  if (!layer || !preset) return doc;
  return preset.apply(doc, layer, { D: doc.duration, h: doc.height, w: doc.width });
}
