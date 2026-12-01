// Efectos de nodo en WebGL2: el contenido del nodo se dibuja en una textura (framebuffer) del tamaño del lienzo, se le
// aplican los efectos en cadena con pasadas de pantalla completa y el resultado se compone sobre el destino.
// Las magnitudes de los efectos están en unidades del documento: `scale` las pasa a píxeles, así la vista previa y la
// exportación (cualquier tamaño y suavizado) se ven igual.
import { fragmentSource, vertexSource } from './fxShaders.js';

const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

export class FxPipeline {
  constructor(gl) {
    this.gl = gl;
    this.programs = new Map();
    this.targets = [];
    this.size = { w: 1, h: 1 };
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  reset() { this.targets.forEach((target) => { target.busy = false; }); }

  // Tamaño del lienzo actual; libera las texturas que ya no sirven.
  setSize(w, h) {
    this.size = { w, h };
    this.targets = this.targets.filter((target) => {
      if (target.busy || (target.w === w && target.h === h)) return true;
      this.destroy(target);
      return false;
    });
  }

  destroy(target) {
    this.gl.deleteFramebuffer(target.fbo);
    this.gl.deleteTexture(target.tex);
  }

  // Textura de trabajo vacía (transparente) del tamaño del lienzo.
  acquire() {
    const { gl } = this;
    const { w, h } = this.size;
    let target = this.targets.find((item) => !item.busy && item.w === w && item.h === h);
    if (!target) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.deleteFramebuffer(fbo); gl.deleteTexture(tex);
        throw new Error('Este navegador no pudo crear el buffer de efectos. Quitá los efectos del nodo o reducí el tamaño.');
      }
      target = { tex, fbo, w, h, busy: false };
      this.targets.push(target);
    }
    target.busy = true;
    this.bind(target);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return target;
  }

  release(target) { if (target) target.busy = false; }

  // Destino de dibujo: una textura de trabajo o (null) el lienzo.
  bind(target) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.fbo : null);
    gl.viewport(0, 0, this.size.w, this.size.h);
  }

  program(name) {
    let entry = this.programs.get(name);
    if (entry) return entry;
    const { gl } = this;
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`Efecto «${name}»: ${gl.getShaderInfoLog(shader)}`);
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource(name)));
    gl.bindAttribLocation(program, 0, 'aPos');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`Efecto «${name}»: ${gl.getProgramInfoLog(program)}`);
    entry = { program, locations: new Map() };
    this.programs.set(name, entry);
    return entry;
  }

  uniformLocation(entry, name) {
    if (!entry.locations.has(name)) entry.locations.set(name, this.gl.getUniformLocation(entry.program, name));
    return entry.locations.get(name);
  }

  // Dibuja un cuadrado de pantalla completa con el programa `name`. `inputs` = [[uniform, textura]], `uniforms` = { nombre: número | [2] | [3] }.
  draw(name, inputs, uniforms) {
    const { gl } = this;
    const entry = this.program(name);
    gl.useProgram(entry.program);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    inputs.forEach(([uniform, target], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, target.tex);
      gl.uniform1i(this.uniformLocation(entry, uniform), unit);
    });
    for (const [key, value] of Object.entries(uniforms)) {
      const location = this.uniformLocation(entry, key);
      if (typeof value === 'number') gl.uniform1f(location, value);
      else if (value.length === 2) gl.uniform2fv(location, value);
      else gl.uniform3fv(location, value);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  // Pasada que escribe en una textura nueva (sin mezcla) a partir de `inputs`.
  pass(name, inputs, uniforms = {}) {
    const { gl } = this;
    const out = this.acquire();
    gl.disable(gl.BLEND);
    this.draw(name, inputs, uniforms);
    return out;
  }

  // Compone `target` sobre el destino ya enlazado, con la función de mezcla que dejó puesta quien llama.
  composite(target, opacity) {
    this.gl.enable(this.gl.BLEND);
    this.draw('copy', [['uTex', target]], { uOpacity: opacity });
  }

  // Gaussiano separable en dos pasadas. Devuelve una textura nueva (o la misma si el radio es imperceptible).
  blur(source, radiusPx) {
    if (radiusPx < 0.25) return source;
    const { w, h } = this.size;
    const sigma = Math.max(0.5, radiusPx / 2);
    const stride = Math.max(1, (sigma * 3) / 32);
    const common = { uSigmaSteps: sigma / stride, uTaps: Math.min(32, Math.ceil((sigma * 3) / stride)) };
    const horizontal = this.pass('blur', [['uTex', source]], { ...common, uStep: [stride / w, 0] });
    const vertical = this.pass('blur', [['uTex', horizontal]], { ...common, uStep: [0, stride / h] });
    this.release(horizontal);
    return vertical;
  }

  // Aplica un efecto resuelto { type, color, params } a `source` y devuelve la textura resultante.
  // Si crea una textura nueva, libera la de entrada (salvo `keep`).
  applyEffect(fx, source, ctx) {
    const { w, h } = this.size;
    const { scale } = ctx;
    const p = fx.params;
    const rgb = hexToRgb(fx.color);
    switch (fx.type) {
      case 'adjust': return this.pass('adjust', [['uTex', source]], { uBrightness: p.brightness, uContrast: p.contrast, uSaturation: p.saturation, uHue: (p.hue * Math.PI) / 180 });
      case 'tint': return this.pass('tint', [['uTex', source]], { uColor: rgb, uAmount: p.amount });
      case 'blur': return p.radius * scale < 0.25 ? source : this.blur(source, p.radius * scale);
      case 'glow': {
        const blurred = this.blur(source, p.radius * scale);
        const out = this.pass('glow', [['uTex', source], ['uBlur', blurred]], { uStrength: p.strength });
        if (blurred !== source) this.release(blurred);
        return out;
      }
      case 'shadow': {
        const blurred = this.blur(source, p.blur * scale);
        const out = this.pass('shadow', [['uTex', source], ['uBlur', blurred]], { uOffset: [(p.dx * scale) / w, (-p.dy * scale) / h], uColor: rgb, uOpacity: p.opacity });
        if (blurred !== source) this.release(blurred);
        return out;
      }
      case 'outline': return p.width * scale < 0.25 ? source : this.pass('outline', [['uTex', source]], { uTexel: [1 / w, 1 / h], uWidth: p.width * scale, uColor: rgb, uOpacity: p.opacity });
      case 'pixelate': return this.pass('pixelate', [['uTex', source]], { uCell: [Math.max(1, p.size * scale) / w, Math.max(1, p.size * scale) / h], uOrigin: ctx.origin });
      default: return source;
    }
  }

  // Cadena de efectos: devuelve la textura final (que puede ser `source`). Las intermedias se liberan.
  run(effects, source, ctx) {
    let current = source;
    for (const fx of effects) {
      const next = this.applyEffect(fx, current, ctx);
      if (next !== current) { this.release(current); current = next; }
    }
    return current;
  }
}
