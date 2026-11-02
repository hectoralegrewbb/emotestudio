// Deformadores de malla. Puros, sobre arreglos planos [x0,y0,x1,y1,…].
//  · Pines (marioneta): Moving Least Squares (Schaefer 2006), modos rígido (conserva la forma) y similitud (admite escala).
//  · Jaula (lattice): grilla de nodos con desplazamientos, interpolación bicúbica Catmull-Rom: el nodo se mueve exactamente lo que lo arrastrás.

// pins: [{ px, py, qx, qy }] (p = posición en reposo, q = posición animada). Devuelve Float32Array nuevo.
export function mlsDeform(vertices, pins, { mode = 'rigid', alpha = 1 } = {}) {
  const out = new Float32Array(vertices.length);
  const n = pins.length;
  if (n === 0) { out.set(vertices); return out; }
  if (n === 1) {
    const dx = pins[0].qx - pins[0].px;
    const dy = pins[0].qy - pins[0].py;
    for (let i = 0; i < vertices.length; i += 2) { out[i] = vertices[i] + dx; out[i + 1] = vertices[i + 1] + dy; }
    return out;
  }
  const w = new Float64Array(n);
  for (let k = 0; k < vertices.length; k += 2) {
    const vx = vertices[k];
    const vy = vertices[k + 1];
    let snapped = -1;
    let sum = 0;
    let psx = 0;
    let psy = 0;
    let qsx = 0;
    let qsy = 0;
    for (let i = 0; i < n; i += 1) {
      const dx = vx - pins[i].px;
      const dy = vy - pins[i].py;
      const d2 = dx * dx + dy * dy;
      if (d2 < 1e-12) { snapped = i; break; }
      w[i] = 1 / Math.pow(d2, alpha);
      sum += w[i];
      psx += w[i] * pins[i].px; psy += w[i] * pins[i].py;
      qsx += w[i] * pins[i].qx; qsy += w[i] * pins[i].qy;
    }
    if (snapped >= 0) { out[k] = pins[snapped].qx; out[k + 1] = pins[snapped].qy; continue; }
    const pcx = psx / sum;
    const pcy = psy / sum;
    const qcx = qsx / sum;
    const qcy = qsy / sum;
    const rx = vx - pcx;
    const ry = vy - pcy;
    let fx = 0;
    let fy = 0;
    let mu = 0;
    for (let i = 0; i < n; i += 1) {
      const phx = pins[i].px - pcx;
      const phy = pins[i].py - pcy;
      const qhx = pins[i].qx - qcx;
      const qhy = pins[i].qy - qcy;
      // M_i = w · [p̂ ; −p̂⊥] · [r ; −r⊥]ᵀ con ⊥(x,y) = (−y,x)
      const m00 = w[i] * (phx * rx + phy * ry);
      const m01 = w[i] * (phx * ry - phy * rx);
      // (fila 1: −p̂⊥ = (phy, −phx); columna 1: −r⊥ = (ry, −rx))
      const m10 = w[i] * (phy * rx - phx * ry);
      const m11 = w[i] * (phy * ry + phx * rx);
      fx += qhx * m00 + qhy * m10;
      fy += qhx * m01 + qhy * m11;
      if (mode === 'similarity') mu += w[i] * (phx * phx + phy * phy);
    }
    if (mode === 'similarity') {
      out[k] = fx / mu + qcx;
      out[k + 1] = fy / mu + qcy;
    } else {
      const len = Math.hypot(fx, fy);
      const r = Math.hypot(rx, ry);
      if (len < 1e-12) { out[k] = vx - pcx + qcx; out[k + 1] = vy - pcy + qcy; continue; }
      out[k] = (r * fx) / len + qcx;
      out[k + 1] = (r * fy) / len + qcy;
    }
  }
  return out;
}

// Jaula: { x0, y0, w, h, cols, rows } → nodos (cols+1)×(rows+1). offsets: Float32Array/Array de 2·nodos (dx, dy).
export function makeLattice(bounds, cols, rows, pad = 0) {
  return { x0: bounds.x0 - pad, y0: bounds.y0 - pad, w: Math.max(1, bounds.w + 2 * pad), h: Math.max(1, bounds.h + 2 * pad), cols: Math.max(1, cols), rows: Math.max(1, rows) };
}
export const latticeNodeCount = (l) => (l.cols + 1) * (l.rows + 1);
export const latticeNodePosition = (l, i) => {
  const cx = i % (l.cols + 1);
  const cy = Math.floor(i / (l.cols + 1));
  return [l.x0 + (cx / l.cols) * l.w, l.y0 + (cy / l.rows) * l.h];
};

const catmull = (p0, p1, p2, p3, t) => 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);

// Suma a cada vértice el campo de desplazamiento de la jaula evaluado en su posición `at` (en reposo). Devuelve Float32Array.
export function latticeDeform(vertices, at, lattice, offsets) {
  const out = new Float32Array(vertices.length);
  const stride = lattice.cols + 1;
  const get = (i, j, c) => {
    const ci = Math.max(0, Math.min(lattice.cols, i));
    const cj = Math.max(0, Math.min(lattice.rows, j));
    return offsets[(cj * stride + ci) * 2 + c] ?? 0;
  };
  for (let k = 0; k < vertices.length; k += 2) {
    const u = ((at[k] - lattice.x0) / lattice.w) * lattice.cols;
    const v = ((at[k + 1] - lattice.y0) / lattice.h) * lattice.rows;
    const uc = Math.max(0, Math.min(lattice.cols, u));
    const vc = Math.max(0, Math.min(lattice.rows, v));
    const i = Math.min(lattice.cols - 1, Math.floor(uc));
    const j = Math.min(lattice.rows - 1, Math.floor(vc));
    const tx = uc - i;
    const ty = vc - j;
    for (let c = 0; c < 2; c += 1) {
      const rowVals = [-1, 0, 1, 2].map((dj) => catmull(get(i - 1, j + dj, c), get(i, j + dj, c), get(i + 1, j + dj, c), get(i + 2, j + dj, c), tx));
      out[k + c] = vertices[k + c] + catmull(rowVals[0], rowVals[1], rowVals[2], rowVals[3], ty);
    }
  }
  return out;
}
