// Sprites procedurales para emisores de partículas (corazones, brillos, gotas…). Se dibujan una vez a un canvas y se guardan como imagen del documento.
const make = (w, h, draw) => {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  return { width: w, height: h, data: new Uint8ClampedArray(data) };
};

const heart = (fill, stroke) => (ctx, w, h) => {
  ctx.translate(w / 2, h * 0.52);
  const s = w / 64;
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(0, 22);
  ctx.bezierCurveTo(-34, -2, -22, -26, -8, -22);
  ctx.bezierCurveTo(-3, -21, 0, -16, 0, -12);
  ctx.bezierCurveTo(0, -16, 3, -21, 8, -22);
  ctx.bezierCurveTo(22, -26, 34, -2, 0, 22);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = stroke; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.ellipse(-12, -12, 5, 3, -0.6, 0, Math.PI * 2); ctx.fill();
};

const sparkle = (fill, stroke) => (ctx, w, h) => {
  ctx.translate(w / 2, h / 2);
  const r = w * 0.46;
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.2;
    ctx[i === 0 ? 'moveTo' : 'lineTo'](Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.lineWidth = 2; ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.stroke();
};

const drop = (ctx, w, h) => {
  ctx.translate(w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(0, -h * 0.4);
  ctx.bezierCurveTo(w * 0.42, h * 0.05, w * 0.34, h * 0.4, 0, h * 0.4);
  ctx.bezierCurveTo(-w * 0.34, h * 0.4, -w * 0.42, h * 0.05, 0, -h * 0.4);
  ctx.fillStyle = '#8fd3ff'; ctx.fill();
  ctx.lineWidth = 2.5; ctx.strokeStyle = '#4a9fe0'; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.beginPath(); ctx.ellipse(-w * 0.1, h * 0.08, 3, 7, 0.3, 0, Math.PI * 2); ctx.fill();
};

const glow = (ctx, w, h) => {
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,240,200,.55)'); g.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
};

export const spriteKinds = [
  ['corazon', 'Corazones rosados', () => make(64, 64, heart('#ff6fa5', '#d93a78'))],
  ['corazonRojo', 'Corazones rojos', () => make(64, 64, heart('#ff4d5e', '#b3202f'))],
  ['brillo', 'Brillos amarillos', () => make(64, 64, sparkle('#fff3a0', '#e8b923'))],
  ['brilloBlanco', 'Brillos blancos', () => make(64, 64, sparkle('#ffffff', '#b9c6e6'))],
  ['gota', 'Gotas / lágrimas', () => make(48, 64, drop)],
  ['halo', 'Destellos suaves', () => make(64, 64, glow)],
];
export const makeSprite = (kind) => (spriteKinds.find(([id]) => id === kind) ?? spriteKinds[0])[2]();
export { make as makeCanvasAsset };
