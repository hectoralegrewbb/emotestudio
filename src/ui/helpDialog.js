import { button, el } from './dom.js';
// Ayuda contextual local; no necesita cuentas, red ni servicios de IA.
export function openHelpDialog() {
  if (document.querySelector('.modal-overlay')) return;
  const previous = document.activeElement;
  const overlay = el('div', { class: 'modal-overlay' });
  const box = el('section', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'helpTitle', tabindex: '-1' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); previous?.focus(); };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') { e.preventDefault(); box.querySelector('button').focus(); }
  };
  const steps = [
    ['1 · Importá tu arte', 'Usá PSD u ORA con una capa por pieza. También podés importar PNG/JPG/WebP o probar «Ejemplo». Medibang: exportá PSD. Krita: exportá ORA o PSD.'],
    ['2 · Elegí y animá una capa', 'Abrí Capas y elegí una pieza. En Inspector aplicá un preajuste para empezar. Con Auto-key, mové el tiempo y arrastrá con Mover (V), Rotar (R) o Escalar (S).'],
    ['3 · Deformá y refiná', 'Pines (N): agregá anclas en la raíz y mové la punta en otro cuadro. Jaula (L): activala en Inspector. Varita (W): seleccioná por color y copiá la región a una capa nueva; no reconoce partes semánticas.'],
    ['Nodos de animación', 'Animá una pieza aparte (ojos que parpadean, una chispa): elegí la capa y pulsá «Capa → nodo». Doble clic en el nodo para editarlo por dentro, y «Salir del nodo» para volver. Con «+» de la biblioteca lo colocás en el cuadro actual las veces que quieras. En el Inspector de cada instancia: inicio, duración, velocidad, tramo, bucle y efectos animables.'],
    ['4 · Revisá el bucle', 'Espacio reproduce/pausa. Flechas avanzan cuadros. Ctrl/Cmd+Z deshace; Ctrl/Cmd+Shift+Z rehace. Supr borra los keyframes seleccionados. En móvil, dos dedos desplazan y amplían el visor.'],
    ['5 · Guardá y exportá', 'Guardar proyecto descarga un .emote editable. La copia local se actualiza al terminar de editar y se recupera desde «Recuperar copia». Exportá GIF/APNG para animación o PNG/WebP para el cuadro actual.'],
    ['Si algo no responde', 'Capa bloqueada: quitá su candado o el de su carpeta. Pieza fuera del visor: pulsá Ajustar. Exportación pesada: reducí tamaño, suavizado o rango. Error de archivo: probá una copia válida o volvé a exportar desde el programa de dibujo.'],
  ];
  box.append(el('h3', { id: 'helpTitle', text: 'De tu dibujo al emote' }), ...steps.flatMap(([title, text]) => [el('strong', { text: title }), el('p', { class: 'hint', text })]), button('Volver al editor', close));
  overlay.append(box); document.body.append(overlay); document.addEventListener('keydown', onKey); box.focus();
}
