// Pistas de animación: keyframes con easing, bucles perfectos y edición pura (devuelve arreglos nuevos). Sin DOM.
// Un keyframe es { t (cuadros, puede ser fraccionario), v (número), e (nombre de easing o [x1,y1,x2,y2]) }.
// El easing de un keyframe gobierna el tramo que sale de él hacia el siguiente.

export const easingPresets = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  easeIn: [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  easeInOut: [0.42, 0, 0.58, 1],
  overshoot: [0.34, 1.56, 0.64, 1], // rebote con pasada: ideal para emotes «saltarines»
  anticipate: [0.36, 0, 0.66, -0.56],
};
export const easingNames = [...Object.keys(easingPresets), 'hold'];

// y de una curva bézier cúbica CSS (0,0)-(x1,y1)-(x2,y2)-(1,1) para el avance u ∈ [0,1].
export function cubicBezier(x1, y1, x2, y2, u) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const bx = (s) => 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s;
  const by = (s) => 3 * (1 - s) * (1 - s) * s * y1 + 3 * (1 - s) * s * s * y2 + s * s * s;
  const dbx = (s) => 3 * (1 - s) * (1 - s) * x1 + 6 * (1 - s) * s * (x2 - x1) + 3 * s * s * (1 - x2);
  let s = u;
  for (let i = 0; i < 8; i += 1) { // Newton
    const err = bx(s) - u;
    if (Math.abs(err) < 1e-7) return by(s);
    const d = dbx(s);
    if (Math.abs(d) < 1e-6) break;
    s -= err / d;
  }
  let lo = 0;
  let hi = 1;
  s = u;
  for (let i = 0; i < 40; i += 1) { // bisección de respaldo
    const x = bx(s);
    if (Math.abs(x - u) < 1e-7) break;
    if (x < u) lo = s; else hi = s;
    s = (lo + hi) / 2;
  }
  return by(s);
}

export function applyEasing(e, u) {
  if (e === 'hold') return 0;
  const c = Array.isArray(e) ? e : easingPresets[e ?? 'easeInOut'] ?? easingPresets.easeInOut;
  return cubicBezier(c[0], c[1], c[2], c[3], u);
}

const byTime = (a, b) => a.t - b.t;

// Valor de la pista en el cuadro t. `loop` + `duration`: la pista se cierra sobre sí misma (último → primero).
export function sampleTrack(keys, t, { loop = false, duration = 0 } = {}) {
  if (!keys || keys.length === 0) return null;
  if (keys.length === 1) return keys[0].v;
  const first = keys[0];
  const last = keys[keys.length - 1];
  let time = t;
  if (loop && duration > 0) time = ((t % duration) + duration) % duration;
  let a;
  let b;
  if (time === first.t) return first.v;
  if (time === last.t) return last.v;
  if (time < first.t) {
    if (loop && duration > 0) { a = { ...last, t: last.t - duration }; b = first; } else return first.v;
  } else if (time > last.t) {
    if (loop && duration > 0) { a = last; b = { ...first, t: first.t + duration }; } else return last.v;
  } else {
    let i = 0;
    while (keys[i + 1].t <= time) i += 1;
    a = keys[i];
    b = keys[i + 1];
  }
  if (a.e === 'hold') return a.v;
  const span = b.t - a.t;
  if (span <= 1e-9) return b.v;
  const u = (time - a.t) / span;
  const k = applyEasing(a.e, u);
  return a.v + (b.v - a.v) * k;
}

const EPS = 1e-6;
export function setKey(keys, t, v, e) {
  const list = (keys ?? []).filter((key) => Math.abs(key.t - t) > EPS);
  const previous = (keys ?? []).find((key) => Math.abs(key.t - t) <= EPS);
  list.push({ t, v, e: e ?? previous?.e ?? 'easeInOut' });
  return list.sort(byTime);
}
export const removeKey = (keys, t) => (keys ?? []).filter((key) => Math.abs(key.t - t) > EPS);
export const moveKey = (keys, from, to) => {
  const key = (keys ?? []).find((item) => Math.abs(item.t - from) <= EPS);
  if (!key) return keys;
  return setKey(removeKey(keys, from), to, key.v, key.e);
};
export const hasKeyAt = (keys, t) => (keys ?? []).some((key) => Math.abs(key.t - t) <= EPS);
export const setKeyEasing = (keys, t, e) => (keys ?? []).map((key) => (Math.abs(key.t - t) <= EPS ? { ...key, e } : key));
