// Diálogo de exportación: formato, tamaño, supersampling, rango, color de borde para GIF; muestra el resultado con vista previa.
import { formats } from '../io/exporter.js';
import { button, download, el, field, numberInput, selectInput } from './dom.js';

const sizes = [28, 56, 112, 128, 256, 512];
const mattes = [['#ffffff', 'Blanco'], ['#1b1d22', 'Oscuro Twitch'], ['#efeff1', 'Claro Twitch'], ['#313338', 'Oscuro Discord'], ['#ffb6c9', 'Rosa']];
const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const prefsKey = 'emotestudio.export';

export function openExportDialog({ doc, currentFrame, runExport }) {
  let prefs = { format: 'gif', size: 112, supersample: 2, matte: '#ffffff', threshold: 128, dither: 0, columns: 0 };
  try { prefs = { ...prefs, ...JSON.parse(localStorage.getItem(prefsKey) ?? '{}') }; } catch { /* sin preferencias guardadas */ }
  const state = { ...prefs, start: 0, end: doc.duration - 1, busy: false, result: null };
  const overlay = el('div', { class: 'modal-overlay' });
  const box = el('div', { class: 'modal' });
  overlay.append(box);
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); if (state.result?.url) URL.revokeObjectURL(state.result.url); };
  const onKey = (e) => { if (e.key === 'Escape' && !state.busy) close(); };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay && !state.busy) close(); });

  const render = () => {
    const height = Math.max(1, Math.round((state.size * doc.height) / doc.width));
    const count = state.format === 'png' ? 1 : Math.max(0, state.end - state.start + 1);
    const progress = el('div', { class: 'progress' }, el('div'));
    const status = el('p', { class: 'hint', text: '' });
    const note = state.format === 'gif'
      ? 'El GIF solo admite transparencia de 1 bit: los bordes suaves se mezclan con el «color de borde» (usá el del fondo donde se verá). Para bordes perfectos exportá APNG o PNG.'
      : state.format === 'apng' ? 'APNG conserva la transparencia completa. Verificá que tu plataforma lo acepte; si no, usá GIF.' : state.format === 'zip' ? 'Un PNG transparente por cuadro: sirve para armar el GIF/WebP en otra herramienta.' : '';
    box.replaceChildren(...[
      el('h3', { text: 'Exportar emote' }),
      field('Formato', selectInput(Object.entries(formats).map(([id, f]) => [id, f.label]), state.format, (v) => { state.format = v; render(); })),
      el('div', { class: 'row' },
        el('label', { text: 'Tamaño' }), selectInput([...new Set([...sizes, state.size])].sort((a, b) => a - b).map((s) => [String(s), `${s} px`]), String(state.size), (v) => { state.size = Number(v); render(); }),
        el('span', { class: 'muted', text: `${state.size} × ${height} px` }),
        el('label', { text: 'o' }), numberInput(state.size, (v) => { state.size = Math.max(8, Math.min(2048, Math.round(v))); render(); }, { digits: 0 })),
      field('Suavizado ×', selectInput([['1', '1 (rápido)'], ['2', '2 (recomendado)'], ['3', '3'], ['4', '4 (lento, máxima calidad)']], String(state.supersample), (v) => { state.supersample = Number(v); })),
      state.format !== 'png' ? el('div', { class: 'row' }, el('label', { text: 'Cuadros' }), numberInput(state.start, (v) => { state.start = Math.max(0, Math.min(state.end, Math.round(v))); render(); }, { digits: 0 }), el('span', { text: 'a' }), numberInput(state.end, (v) => { state.end = Math.max(state.start, Math.min(doc.duration, Math.round(v))); render(); }, { digits: 0 }), el('span', { class: 'muted', text: `${count} cuadros · ${doc.fps} fps` })) : el('p', { class: 'hint', text: `Se exporta el cuadro actual (${currentFrame}).` }),
      state.format === 'gif' ? el('div', { class: 'row' }, el('label', { text: 'Color de borde' }), el('input', { type: 'color', class: 'swatch', value: state.matte, onInput: (e) => { state.matte = e.target.value; } }), selectInput(mattes, '', (v) => { if (v) { state.matte = v; render(); } }),
        el('label', { text: 'Umbral' }), numberInput(state.threshold, (v) => { state.threshold = Math.max(1, Math.min(255, Math.round(v))); }, { digits: 0 }),
        el('label', { text: 'Tramado' }), selectInput([['0', 'Sin'], ['0.5', 'Suave'], ['1', 'Fuerte']], String(state.dither), (v) => { state.dither = Number(v); })) : null,
      state.format === 'sheet' ? field('Columnas (0 = auto)', numberInput(state.columns, (v) => { state.columns = Math.max(0, Math.round(v)); }, { digits: 0 })) : null,
      note ? el('p', { class: 'hint', text: note }) : null,
      progress, status,
      state.result ? el('div', { class: 'card' }, el('div', { class: 'head' }, el('span', { class: 'grow', text: `${state.result.name} · ${(state.result.bytes.length / 1024).toFixed(1)} KB · ${state.result.frames} cuadro(s) · ${state.result.width}×${state.result.height}` })),
        state.result.previewable ? el('div', { class: 'viewport checker', style: 'height:150px;display:flex;align-items:center;justify-content:center;border-radius:8px' }, el('img', { src: state.result.url, alt: 'vista previa', style: 'max-height:140px;image-rendering:auto' })) : null,
        el('p', { class: 'hint', text: 'Revisá el peso: muchas plataformas limitan el tamaño del archivo.' }),
        el('div', { class: 'row' }, button('Descargar de nuevo', () => download(state.result.bytes, state.result.name, state.result.mime)))) : null,
      el('div', { class: 'row' },
        button(state.busy ? 'Exportando…' : 'Exportar y descargar', async () => {
          if (state.busy) return;
          state.busy = true;
          localStorage.setItem(prefsKey, JSON.stringify({ format: state.format, size: state.size, supersample: state.supersample, matte: state.matte, threshold: state.threshold, dither: state.dither, columns: state.columns }));
          const bar = progress.firstChild;
          try {
            const result = await runExport({ ...state, matte: hexToRgb(state.matte), currentFrame, onProgress: (p) => { bar.style.width = `${Math.round(p * 100)}%`; } });
            if (state.result?.url) URL.revokeObjectURL(state.result.url);
            const previewable = ['gif', 'apng', 'png', 'sheet', 'webp'].includes(state.format);
            state.result = { ...result, previewable, url: URL.createObjectURL(new Blob([result.bytes], { type: result.mime })) };
            download(result.bytes, result.name, result.mime);
          } catch (error) {
            status.textContent = `Error: ${error.message}`;
            status.style.color = 'var(--bad)';
          }
          state.busy = false;
          render();
        }, { cls: 'accent' }),
        button('Cerrar', () => { if (!state.busy) close(); })),
    ].filter(Boolean));
  };
  render();
  document.body.append(overlay);
}
