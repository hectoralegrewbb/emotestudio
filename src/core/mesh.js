// Malla deformable de una capa: grilla de celdas que cubre solo lo que tiene píxeles (alfa) + margen. Sin DOM.
// Coordenadas en píxeles locales de la imagen de la capa (origen arriba-izquierda). UV = posición / tamaño.

// image: { data: Uint8ClampedArray RGBA, width, height }. Devuelve { vertices: number[] (x,y,…), triangles: number[], cell }.
export function generateMesh(image, { cell = 16, threshold = 8, margin = 2 } = {}) {
  const { data, width, height } = image;
  const size = Math.max(4, Math.round(cell));
  const nx = Math.ceil(width / size);
  const ny = Math.ceil(height / size);
  const filled = new Uint8Array(nx * ny);
  // celda ocupada si algún píxel (dilatado en `margin`) supera el umbral de alfa
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] <= threshold) continue;
      const x0 = Math.max(0, Math.floor((x - margin) / size));
      const x1 = Math.min(nx - 1, Math.floor((x + margin) / size));
      const y0 = Math.max(0, Math.floor((y - margin) / size));
      const y1 = Math.min(ny - 1, Math.floor((y + margin) / size));
      for (let j = y0; j <= y1; j += 1) for (let i = x0; i <= x1; i += 1) filled[j * nx + i] = 1;
    }
  }
  const index = new Map();
  const vertices = [];
  const vertexOf = (i, j) => {
    const key = j * (nx + 1) + i;
    let id = index.get(key);
    if (id === undefined) {
      id = vertices.length / 2;
      vertices.push(Math.min(width, i * size), Math.min(height, j * size));
      index.set(key, id);
    }
    return id;
  };
  const triangles = [];
  for (let j = 0; j < ny; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      if (!filled[j * nx + i]) continue;
      const a = vertexOf(i, j);
      const b = vertexOf(i + 1, j);
      const c = vertexOf(i + 1, j + 1);
      const d = vertexOf(i, j + 1);
      triangles.push(a, b, c, a, c, d);
    }
  }
  if (!triangles.length) return fallbackQuad(width, height, size);
  return { vertices, triangles, cell: size };
}

// Capa sin píxeles visibles: un rectángulo, para que siempre haya algo editable.
function fallbackQuad(width, height, size) {
  return { vertices: [0, 0, width, 0, width, height, 0, height], triangles: [0, 1, 2, 0, 2, 3], cell: size };
}

export const meshBounds = (vertices) => {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < vertices.length; i += 2) {
    x0 = Math.min(x0, vertices[i]); x1 = Math.max(x1, vertices[i]);
    y0 = Math.min(y0, vertices[i + 1]); y1 = Math.max(y1, vertices[i + 1]);
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
};

// Triángulo que contiene al punto (en coordenadas locales) o -1; sirve para poner pines «sobre la malla».
export function pickTriangle(mesh, x, y) {
  const v = mesh.vertices;
  const t = mesh.triangles;
  for (let k = 0; k < t.length; k += 3) {
    const ax = v[t[k] * 2], ay = v[t[k] * 2 + 1];
    const bx = v[t[k + 1] * 2], by = v[t[k + 1] * 2 + 1];
    const cx = v[t[k + 2] * 2], cy = v[t[k + 2] * 2 + 1];
    const d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(d) < 1e-12) continue;
    const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / d;
    const w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / d;
    if (u >= -1e-9 && w >= -1e-9 && u + w <= 1 + 1e-9) return k / 3;
  }
  return -1;
}
