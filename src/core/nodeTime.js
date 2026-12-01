// Tiempo de un nodo: traduce el cuadro de la composición que lo contiene al cuadro propio del nodo. Puro, sin DOM.
// El nodo tiene su duración y sus fps; la instancia decide cuándo arranca, cuánto dura, a qué velocidad, qué tramo
// reproduce y cómo se comporta al terminar (repetir, una vez, ida y vuelta).

export const loopModes = ['loop', 'once', 'pingpong'];
export const edgeModes = ['hide', 'hold'];
export const clipLimits = { speedMin: 0.05, speedMax: 20 };

export const clipDefaults = () => ({
  start: 0, // cuadro de la composición donde arranca
  length: null, // cuadros de la composición que dura (null = sin fin)
  speed: 1, // multiplicador de velocidad
  trimIn: 0, // primer cuadro del nodo que se reproduce
  trimOut: null, // cuadro final del nodo (null = su duración)
  loop: 'loop',
  reverse: false,
  stepped: false, // cuadros enteros: sin interpolar entre cuadros (estilo retro)
  before: 'hide', // antes de arrancar: ocultar o mantener el primer cuadro
  after: 'hide', // pasada la duración: ocultar o mantener el último cuadro
});

export const clipOf = (layer) => ({ ...clipDefaults(), ...(layer.clip ?? {}) });

// Tramo reproducido del nodo [a, b] en cuadros propios.
export function trimRange(def, clip) {
  const a = Math.max(0, Math.min(def.duration, clip.trimIn ?? 0));
  const bRaw = clip.trimOut ?? def.duration;
  const b = Math.max(a, Math.min(def.duration, bRaw));
  return { a, b, span: b - a };
}

// Cuadros del nodo por cada cuadro de la composición.
export const clipRate = (doc, def, clip) => (def.fps / Math.max(1, doc.fps)) * Math.max(clipLimits.speedMin, Math.min(clipLimits.speedMax, clip.speed ?? 1));

// Duración de un ciclo del nodo medida en cuadros de la composición (para dibujar la barra de reproducción).
export function clipCycleLength(doc, layer, def) {
  const clip = clipOf(layer);
  const { span } = trimRange(def, clip);
  const rate = clipRate(doc, def, clip);
  return rate > 0 ? span / rate : 0;
}

// Cuadro propio del nodo en el cuadro `t` de la composición; null = el nodo no se ve en ese cuadro.
export function nodeLocalTime(doc, layer, def, t) {
  const clip = clipOf(layer);
  let elapsed = t - (clip.start ?? 0);
  if (elapsed < 0) {
    if (clip.before !== 'hold') return null;
    elapsed = 0;
  }
  if (clip.length !== null && clip.length !== undefined && elapsed > clip.length) {
    if (clip.after !== 'hold') return null;
    elapsed = clip.length;
  }
  const { a, span } = trimRange(def, clip);
  const position = elapsed * clipRate(doc, def, clip);
  let p;
  if (span <= 1e-9) p = 0;
  else if (clip.loop === 'once') p = Math.min(position, span);
  else if (clip.loop === 'pingpong') {
    const q = position % (2 * span);
    p = q <= span ? q : 2 * span - q;
  } else p = position % span;
  if (clip.reverse) p = span - p;
  let local = a + p;
  if (clip.stepped) local = Math.floor(local + 1e-6);
  return Math.max(0, Math.min(def.duration, local));
}
