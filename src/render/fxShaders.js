// Shaders de los efectos de nodo: pasadas de pantalla completa sobre texturas con alfa premultiplicado (GLSL ES 3.00).
// Cada efecto del catálogo (core/nodeFx.js) tiene su fragmento; fxPipeline.js los encadena.
export const vertexSource = `#version 300 es
in vec2 aPos;
out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const header = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uTex;
`;

export const fragments = {
  // Compone una textura sobre el destino actual (la mezcla la fija quien llama).
  copy: `uniform float uOpacity;
void main() { outColor = texture(uTex, vUv) * uOpacity; }`,

  adjust: `uniform float uBrightness; uniform float uContrast; uniform float uSaturation; uniform float uHue;
vec3 hueRotate(vec3 c, float a) {
  float cs = cos(a); float sn = sin(a);
  return vec3(
    dot(c, vec3(0.213 + cs * 0.787 - sn * 0.213, 0.715 - cs * 0.715 - sn * 0.715, 0.072 - cs * 0.072 + sn * 0.928)),
    dot(c, vec3(0.213 - cs * 0.213 + sn * 0.143, 0.715 + cs * 0.285 + sn * 0.140, 0.072 - cs * 0.072 - sn * 0.283)),
    dot(c, vec3(0.213 - cs * 0.213 - sn * 0.787, 0.715 - cs * 0.715 + sn * 0.715, 0.072 + cs * 0.928 + sn * 0.072)));
}
void main() {
  vec4 p = texture(uTex, vUv);
  if (p.a <= 0.0) { outColor = vec4(0.0); return; }
  vec3 c = p.rgb / p.a;
  c = hueRotate(c, uHue);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, uSaturation);
  c = clamp((c - 0.5) * uContrast + 0.5 + uBrightness, 0.0, 1.0);
  outColor = vec4(c * p.a, p.a);
}`,

  tint: `uniform vec3 uColor; uniform float uAmount;
void main() {
  vec4 p = texture(uTex, vUv);
  if (p.a <= 0.0) { outColor = vec4(0.0); return; }
  vec3 c = mix(p.rgb / p.a, uColor, uAmount);
  outColor = vec4(c * p.a, p.a);
}`,

  // Gaussiano separable. uStep = dirección × tamaño de texel × salto; uSigmaSteps = sigma medido en pasos.
  blur: `uniform vec2 uStep; uniform float uSigmaSteps; uniform float uTaps;
void main() {
  vec4 sum = texture(uTex, vUv);
  float total = 1.0;
  for (int i = 1; i <= 32; i++) {
    float fi = float(i);
    if (fi > uTaps) break;
    float w = exp(-0.5 * fi * fi / (uSigmaSteps * uSigmaSteps));
    sum += (texture(uTex, vUv + uStep * fi) + texture(uTex, vUv - uStep * fi)) * w;
    total += 2.0 * w;
  }
  outColor = sum / total;
}`,

  // Resplandor: el nodo más su versión desenfocada sumada (aditivo con alfa premultiplicado).
  glow: `uniform sampler2D uBlur; uniform float uStrength;
void main() { outColor = clamp(texture(uTex, vUv) + texture(uBlur, vUv) * uStrength, 0.0, 1.0); }`,

  // Sombra: el alfa desenfocado, desplazado y teñido, por detrás del nodo. uOffset en coordenadas de textura (y hacia arriba).
  shadow: `uniform sampler2D uBlur; uniform vec2 uOffset; uniform vec3 uColor; uniform float uOpacity;
void main() {
  vec4 src = texture(uTex, vUv);
  float a = texture(uBlur, vUv - uOffset).a * uOpacity;
  outColor = src + vec4(uColor * a, a) * (1.0 - src.a);
}`,

  // Contorno: máximo del alfa en tres anillos de 16 direcciones alrededor del píxel.
  outline: `uniform vec2 uTexel; uniform float uWidth; uniform vec3 uColor; uniform float uOpacity;
void main() {
  vec4 src = texture(uTex, vUv);
  float m = 0.0;
  for (int r = 1; r <= 3; r++) {
    float radius = uWidth * float(r) / 3.0;
    for (int k = 0; k < 16; k++) {
      float ang = 6.2831853 * float(k) / 16.0;
      m = max(m, texture(uTex, vUv + vec2(cos(ang), sin(ang)) * radius * uTexel).a);
    }
  }
  float a = m * uOpacity;
  outColor = src + vec4(uColor * a, a) * (1.0 - src.a);
}`,

  // Mosaico anclado en la esquina superior izquierda del documento (igual en pantalla y en la exportación).
  pixelate: `uniform vec2 uCell; uniform vec2 uOrigin;
void main() {
  vec2 p = vec2(vUv.x - uOrigin.x, uOrigin.y - vUv.y);
  vec2 cell = floor(p / uCell) + 0.5;
  outColor = texture(uTex, vec2(uOrigin.x + cell.x * uCell.x, uOrigin.y - cell.y * uCell.y));
}`,
};

export const fragmentSource = (name) => `${header}${fragments[name]}`;
