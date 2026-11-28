import { exportPlan, formats } from '../io/exporter.js';
import { button, download, el, field, numberInput, selectInput } from './dom.js';
const prefsKey = 'emotestudio.export';
const defaults = { format: 'gif', size: 112, supersample: 2, matte: '#ffffff', threshold: 128, dither: 0, columns: 0 };

export function openExportDialog({ doc, currentFrame, runExport }) {
  if (document.querySelector('.modal-overlay')) return;
  const returnFocus = document.activeElement;
  let prefs = defaults;
  try {
    const saved = { ...defaults, ...JSON.parse(localStorage.getItem(prefsKey) || '{}') };
    exportPlan(doc, { ...saved, currentFrame });
    if (/^#[0-9a-f]{6}$/i.test(saved.matte)) prefs = saved;
  } catch { /* Las preferencias dañadas o bloqueadas no impiden exportar. */ }
  const state = { ...prefs, start: 0, end: doc.duration - 1, busy: false, result: null, error: '', progress: 0 };
  let controller;
  const overlay = el('div', { class: 'modal-overlay' });
  const box = el('section', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'exportTitle', tabindex: '-1' });
  overlay.append(box);
  const close = () => {
    if (state.busy) return;
    overlay.remove(); document.removeEventListener('keydown', onKey);
    if (state.result?.url) URL.revokeObjectURL(state.result.url);
    returnFocus?.focus();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); if (state.busy) controller?.abort(); else close(); }
    if (e.key === 'Tab') {
      const nodes = [...box.querySelectorAll('button, input, select')].filter((n) => !n.matches(':disabled'));
      const first = nodes[0], last = nodes.at(-1);
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box)) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    }
  };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });

  function render() {
    const still = ['png', 'webp'].includes(state.format);
    let plan, invalid = '';
    try { plan = exportPlan(doc, { ...state, currentFrame }); } catch (error) { invalid = error.message; }
    const progressValue = el('div', { style: `width:${state.progress * 100}%` });
    const status = el('p', { class: 'hint', role: 'status', 'aria-live': 'polite', text: state.error || invalid || (state.busy ? `Renderizando cuadros… ${Math.round(state.progress * 100)} %` : plan ? `${plan.times.length} cuadro(s) · ${plan.width}×${plan.height} px · memoria estimada ${(plan.memory / 1048576).toFixed(0)} MB` : '') });
    if (state.error || invalid) status.style.color = 'var(--bad)';
    const controls = el('fieldset', { class: 'export-controls', disabled: state.busy },
      field('Formato', selectInput(Object.entries(formats).map(([id, f]) => [id, f.label]), state.format, (v) => { state.format = v; state.error = ''; render(); })),
      field('Ancho (px)', numberInput(state.size, (v) => { state.size = Math.round(v); render(); }, { min: 8, max: 2048, digits: 0 })),
      el('div', { class: 'row' }, ...[28, 56, 112, 128, 256, 512].map((size) => button(`${size}`, () => { state.size = size; render(); }, { active: state.size === size }))),
      field('Suavizado', selectInput([['1', '×1 · rápido'], ['2', '×2 · recomendado'], ['3', '×3'], ['4', '×4 · máxima calidad']], String(state.supersample), (v) => { state.supersample = Number(v); render(); })),
      still ? el('p', { class: 'hint', text: `Se exporta el cuadro actual (${Math.min(currentFrame, doc.duration - 1)}).` }) : el('div', { class: 'row' },
        el('label', { text: 'Desde' }), numberInput(state.start, (v) => { state.start = Math.round(v); render(); }, { min: 0, max: doc.duration - 1, digits: 0 }),
        el('label', { text: 'Hasta' }), numberInput(state.end, (v) => { state.end = Math.round(v); render(); }, { min: 0, max: doc.duration - 1, digits: 0 })),
      state.format === 'gif' ? el('div', { class: 'row' },
        el('label', { text: 'Color de borde' }), el('input', { type: 'color', value: state.matte, onInput: (e) => { state.matte = e.target.value; } }),
        field('Umbral alfa', numberInput(state.threshold, (v) => { state.threshold = Math.round(v); }, { min: 1, max: 255, digits: 0 })),
        field('Tramado', selectInput([['0', 'Sin'], ['0.5', 'Suave'], ['1', 'Fuerte']], String(state.dither), (v) => { state.dither = Number(v); }))) : null,
      state.format === 'sheet' ? field('Columnas (0 auto)', numberInput(state.columns, (v) => { state.columns = Math.round(v); render(); }, { min: 0, max: 600, digits: 0 })) : null,
      el('p', { class: 'hint', text: state.format === 'gif' ? 'GIF usa transparencia de 1 bit. El color de borde debe coincidir con el fondo de destino. APNG conserva alfa completo.' : 'La exportación conserva la transparencia. El fondo del visor no se incluye.' }));
    const start = button(state.busy ? 'Exportando…' : state.error ? 'Reintentar exportación' : 'Exportar y descargar', async () => {
      if (state.busy) return;
      state.busy = true; state.error = ''; state.progress = 0; controller = new AbortController();
      // storage puede estar deshabilitado; nunca debe dejar el diálogo bloqueado.
      try { localStorage.setItem(prefsKey, JSON.stringify(Object.fromEntries(Object.keys(defaults).map((k) => [k, state[k]])))); } catch { /* Preferencias opcionales. */ }
      render();
      try {
        const result = await runExport({ ...state, currentFrame, matte: [1, 3, 5].map((i) => parseInt(state.matte.slice(i, i + 2), 16)), signal: controller.signal,
          onProgress: (p) => {
            state.progress = p;
            const bar = box.querySelector('.progress');
            bar.firstChild.style.width = `${Math.round(p * 100)}%`; bar.setAttribute('aria-valuenow', String(Math.round(p * 100)));
            box.querySelector('[role="status"]').textContent = p === 1 ? 'Codificando archivo…' : `Renderizando cuadros… ${Math.round(p * 100)} %`;
          } });
        if (state.result?.url) URL.revokeObjectURL(state.result.url);
        state.result = { ...result, url: URL.createObjectURL(new Blob([result.bytes], { type: result.mime })) };
        download(result.bytes, result.name, result.mime);
      } catch (error) { state.error = error.name === 'AbortError' ? 'Exportación cancelada. Podés ajustar las opciones y reintentar.' : `${error.message} Ajustá las opciones y reintentá.`; }
      finally { state.busy = false; render(); box.querySelector('.accent')?.focus(); }
    }, { cls: 'accent' });
    start.disabled = state.busy || Boolean(invalid);
    box.replaceChildren(el('h3', { id: 'exportTitle', text: 'Exportar emote' }), controls,
      el('div', { class: 'progress', role: 'progressbar', 'aria-label': 'Exportación', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(state.progress * 100)) }, progressValue), status,
      state.result ? el('div', { class: 'card' },
        el('p', { text: `${state.result.name} · ${(state.result.bytes.length / 1024).toFixed(1)} KB · ${state.result.width}×${state.result.height}` }),
        state.result.mime.startsWith('image/') ? el('div', { class: 'checker export-preview' }, el('img', { src: state.result.url, alt: 'Vista previa de la exportación' })) : null,
        button('Descargar de nuevo', () => download(state.result.bytes, state.result.name, state.result.mime))) : null,
      el('div', { class: 'row' }, start, button(state.busy ? 'Cancelar exportación' : 'Cerrar', () => state.busy ? controller.abort() : close())));
    box.setAttribute('aria-busy', String(state.busy));
  }
  render(); document.body.append(overlay); box.focus();
}
