// Renderizador WebGL2 de mallas texturadas con transparencia (alfa premultiplicado). Dibuja la lista de `evaluateFrame`.
// Una instancia por canvas. La textura de cada imagen se sube una sola vez (las imágenes son inmutables por id).
import { unpremultiplyFlip } from '../io/pixels.js';
import { isGroup } from '../core/frameItems.js';
import { FxPipeline } from './fxPipeline.js';

const vertexSource = `#version 300 es
in vec2 aPos; in vec2 aUv; in float aAlpha;
uniform vec2 uDoc;
out vec2 vUv; out float vAlpha;
void main() {
  vUv = aUv; vAlpha = aAlpha;
  gl_Position = vec4(aPos.x / uDoc.x * 2.0 - 1.0, 1.0 - aPos.y / uDoc.y * 2.0, 0.0, 1.0);
}`;
const fragmentSource = `#version 300 es
precision mediump float;
in vec2 vUv; in float vAlpha;
uniform sampler2D uTex;
out vec4 outColor;
void main() { outColor = texture(uTex, vUv) * vAlpha; }`;

// Modos de mezcla con alfa premultiplicado. «multiply» solo afecta donde ya hay algo debajo (sombras sobre la piel, no sobre el vacío).
const blends = {
  normal: (gl) => gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA),
  multiply: (gl) => gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA),
  screen: (gl) => gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR),
  add: (gl) => gl.blendFunc(gl.ONE, gl.ONE),
};

export class GlRenderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('Este navegador no tiene WebGL2');
    this.canvas = canvas;
    this.gl = gl;
    this.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.textures = new Map();
    this.textureAssets = new Map();
    this.fx = new FxPipeline(gl);
    this.program = this.link(vertexSource, fragmentSource);
    this.loc = { pos: gl.getAttribLocation(this.program, 'aPos'), uv: gl.getAttribLocation(this.program, 'aUv'), alpha: gl.getAttribLocation(this.program, 'aAlpha'), doc: gl.getUniformLocation(this.program, 'uDoc'), tex: gl.getUniformLocation(this.program, 'uTex') };
    this.buffers = { pos: gl.createBuffer(), uv: gl.createBuffer(), alpha: gl.createBuffer(), index: gl.createBuffer() };
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    [['pos', this.loc.pos, 2], ['uv', this.loc.uv, 2], ['alpha', this.loc.alpha, 1]].forEach(([key, location, size]) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers[key]);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers.index);
    gl.enable(gl.BLEND);
  }

  link(vs, fs) {
    const { gl } = this;
    const make = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, make(gl.VERTEX_SHADER, vs));
    gl.attachShader(program, make(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    return program;
  }

  // Sube (si hace falta) la textura de una imagen { data RGBA recto, width, height }.
  texture(assetId, asset) {
    let entry = this.textures.get(assetId);
    if (entry && this.textureAssets.get(assetId) === asset) return entry;
    if (entry) this.forget(assetId);
    if (asset.width > this.maxTextureSize || asset.height > this.maxTextureSize) throw new Error('Imagen demasiado grande para la GPU de este dispositivo. Reducí su tamaño e importala de nuevo.');
    const { gl } = this;
    const pre = new Uint8Array(asset.data.length);
    for (let i = 0; i < asset.data.length; i += 4) {
      const a = asset.data[i + 3] / 255;
      pre[i] = asset.data[i] * a; pre[i + 1] = asset.data[i + 1] * a; pre[i + 2] = asset.data[i + 2] * a; pre[i + 3] = asset.data[i + 3];
    }
    entry = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, entry);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, asset.width, asset.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, pre);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.textures.set(assetId, entry);
    this.textureAssets.set(assetId, asset);
    return entry;
  }

  forget(assetId) {
    const entry = this.textures.get(assetId);
    if (entry) this.gl.deleteTexture(entry);
    this.textures.delete(assetId);
    this.textureAssets.delete(assetId);
  }

  // Dibuja `items` a un tamaño de píxeles dado. `view` (opcional) = { x, y, scale }: coordenadas del documento → píxeles (zoom/paneo).
  // Los elementos pueden ser hojas (una malla) o grupos (un nodo con efectos o mezcla propia, ver core/frameItems.js).
  draw(doc, items, width, height, view = null, clear = true) {
    const { gl } = this;
    for (const id of this.textures.keys()) if (!doc.assets[id]) this.forget(id);
    if (width > this.maxTextureSize || height > this.maxTextureSize) throw new Error('El tamaño supera el límite de la GPU. Reducí el tamaño o el suavizado.');
    if (this.canvas.width !== width || this.canvas.height !== height) { this.canvas.width = width; this.canvas.height = height; }
    this.fx.reset(); // si un dibujo anterior falló a mitad, no quedan texturas de trabajo ocupadas
    this.fx.setSize(width, height);
    this.fx.bind(null);
    if (clear) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    // el «documento visible» en píxeles: sin view, todo el documento llena el canvas
    const docW = view ? width / view.scale : doc.width;
    const docH = view ? height / view.scale : doc.height;
    gl.uniform2f(this.loc.doc, docW, docH);
    gl.uniform1i(this.loc.tex, 0);
    const shift = view ? [view.x, view.y] : [0, 0];
    const scale = view ? view.scale : width / doc.width;
    const layerBlend = new Map(doc.layers.map((layer) => [layer.id, layer.blend]));
    const state = { doc, shift, layerBlend, scale, origin: [(-shift[0] * scale) / width, 1 + (shift[1] * scale) / height], target: null };
    this.drawList(items, state);
  }

  drawList(items, state) {
    for (const item of items) {
      if (isGroup(item)) this.drawGroup(item, state);
      else this.drawLeaf(item, state);
    }
  }

  drawLeaf(item, state) {
    const { gl } = this;
    const asset = state.doc.assets[item.assetId];
    if (!asset?.data) return;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.enable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture(item.assetId, asset));
    (blends[item.blend ?? state.layerBlend.get(item.layerId)] ?? blends.normal)(gl);
    const { shift } = state;
    let positions = item.positions;
    if (shift[0] || shift[1]) {
      positions = new Float32Array(item.positions.length);
      for (let i = 0; i < positions.length; i += 2) { positions[i] = item.positions[i] - shift[0]; positions[i + 1] = item.positions[i + 1] - shift[1]; }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.pos);
    gl.bufferData(gl.ARRAY_BUFFER, positions, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.uv);
    gl.bufferData(gl.ARRAY_BUFFER, item.uvs, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffers.alpha);
    gl.bufferData(gl.ARRAY_BUFFER, item.alphas, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.buffers.index);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, item.indices, gl.DYNAMIC_DRAW);
    gl.drawElements(gl.TRIANGLES, item.indices.length, gl.UNSIGNED_INT, 0);
  }

  // Un nodo con efectos: se dibuja aparte, se le aplican los efectos y se compone con su mezcla y opacidad.
  drawGroup(group, state) {
    const { gl, fx } = this;
    const parent = state.target;
    let target = fx.acquire();
    try {
      state.target = target;
      this.drawList(group.items, state);
      state.target = parent;
      target = fx.run(group.fx, target, state);
      fx.bind(parent);
      gl.enable(gl.BLEND);
      (blends[group.blend] ?? blends.normal)(gl);
      fx.composite(target, group.opacity);
    } finally {
      state.target = parent;
      fx.release(target);
    }
  }

  // Cuadro final como RGBA recto (sin premultiplicar) de `width`×`height`, listo para codificar.
  renderFrame(doc, items, width, height) {
    this.draw(doc, items, width, height);
    const premult = new Uint8Array(width * height * 4);
    this.gl.readPixels(0, 0, width, height, this.gl.RGBA, this.gl.UNSIGNED_BYTE, premult);
    return { data: unpremultiplyFlip(premult, width, height), width, height };
  }
}
