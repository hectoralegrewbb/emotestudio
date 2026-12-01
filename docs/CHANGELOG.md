# Cambios

## 2026-12-01 — Nodos de animación

- Nuevo: **nodos** = sub-composiciones reutilizables (capas, carpetas, duración y fps propios). Se crean desde una capa («Capa → nodo») o vacíos, se editan por dentro (doble clic / ⏎, barra «Salir del nodo») y se colocan en cualquier cuadro como instancias.
- Cada instancia tiene su reproducción (inicio, duración, velocidad, tramo, bucle/una vez/ida y vuelta, reverso, a saltos, antes/después) y hasta 16 efectos animables (ajuste de color, teñir, desenfoque, resplandor, sombra, contorno, pixelar) más modo de mezcla propio.
- Los nodos se anidan hasta 8 niveles sin ciclos; «Hacer único» separa una instancia de la definición compartida.
- Render: efectos WebGL2 con buffers intermedios (`render/fxPipeline.js`); el worker transfiere buffers de grupos (`collectTransfers`).
- Formato `.emote`: `project.json` suma `nodes` y capas `kind: "node"`; los proyectos anteriores abren igual. Validación en `io/project.js`.
- Pruebas: `tests/nodes.test.mjs` y e2e `tests/e2e/nodes.cjs` (píxeles de efectos, ámbito, deshacer, guardado).
- Análisis y límites: `docs/NODOS.md`.

## 2026-11-29 — Corrección de reproducción publicada

- **Causa reproducida:** durante playback se descartaba toda pose si su tiempo difería del reloj actual. Con worker más lento que requestAnimationFrame, el reloj avanzaba pero ningún cuadro llegaba al canvas. Sonda en el sitio publicado con retraso de 80 ms: 0 dibujos en 1.2 s.
- El viewport acepta cuadros terminados del documento actual durante playback y mantiene una sola solicitud en vuelo. Pausado o al hacer scrubbing exige el tiempo vigente; cambiar de documento sigue invalidando resultados anteriores.
- Pivote, pines y jaula se dibujan en el tiempo del cuadro visible, evitando controles adelantados a la imagen.
- Cambiar Play/Pausa solicita el cuadro final; abrir Exportar pausa la reproducción; mantener Espacio no alterna por autorepeat.
- Reducir duración o rehacer una duración menor limita el reloj y evita exportaciones fuera de rango. `setTime` rechaza valores no finitos.
- Escalón aplica el valor correcto en el cuadro exacto de cada keyframe, incluidos primero/último del bucle.
- Los fallos de dibujo se comunican y pausan la reproducción; no se interpretan como errores del worker ni provocan un segundo dibujo por fallback.
- Nueva prueba de navegador comprueba cambios reales de píxeles, tiempos dibujados, solicitud única y overlay con worker lento/fallido, en escritorio y móvil. Cubre pausa, scrubbing, exportación, fin sin bucle, reinicio y Espacio sostenido. Usa APP_URL para comprobar también GitHub Pages y sus rutas bajo /emotestudio/.
- Pages requiere el workflow reutilizable de pruebas antes de publicar y ejecuta una prueba de reproducción sobre la URL publicada después del despliegue.
- Sin cambios al formato `.emote`, credenciales ni política de almacenamiento.

### Pendiente

- Las pruebas móviles usan emulación Chromium; queda comprobar hardware Android/iOS y proyectos reales de gran tamaño.
- Los demás pendientes de la revisión anterior conservan su alcance; esta corrección se limita a reproducción, sincronización, límites de tiempo y verificación del deploy.

## 2026-11-28 — Fiabilidad y utilidad del editor

Alcance autorizado: revisión y mejoras de Emote Studio. Se conservaron nombres, estructura de módulos y firmas previas; las nuevas funciones son APIs explícitas.

### Corregido e implementado

- Estado guardado consistente con deshacer/rehacer; selecciones de varita/keyframes limpiadas al reemplazar documento. Reemplazar detiene reproducción.
- Agregar imágenes/partículas no muta assets de documentos anteriores.
- Recuperación local con debounce, aviso de copia anterior, restauración explícita, borrado y mensajes ante almacenamiento no disponible.
- WebP renderiza solo el cuadro actual; PNG/WebP al final de la timeline usan el último cuadro exportable.
- Exportación valida rango, formato, tamaño, fps, memoria y GPU. Paso inválido ya no puede generar un bucle infinito. Saltos de cuadros conservan tiempo de reproducción.
- Diálogo de exportación con progreso, cancelación, errores persistentes, reintento y controles deshabilitados; preferencias bloqueadas no dejan la operación ocupada.
- Segmentación sin solapamientos ni reservas/barridos completos por cada región chica. Hasta 16 partes; los píxeles restantes se conservan en «Detalles restantes».
- Worker: una solicitud en vuelo, documento liviano reutilizado al reproducir, timeout/fallback. Texturas y thumbnails coherentes al abrir assets con IDs reutilizados.
- Atajos reales Ctrl/Cmd+C/V de keyframes, conservando easing; Supr usa la selección múltiple. Diálogos no reciben atajos globales del editor.
- Entradas numéricas rechazan vacíos/no finitos y respetan límites; restricciones de dimensiones y partículas en inspector.
- Interacciones canceladas por el navegador liberan drag; foco visible conservado para teclado.
- Móvil 320/768 y escritorio 1024: paneles acotados, bandas desplazables, Exportar visible, reencuadre al redimensionar, controles táctiles y movimiento reducido.
- Ayuda de uso y resolución de bloqueos dentro del editor.
- Suites de regresión, Playwright reproducible y CI.

### Evidencia

- `npm test`: pruebas existentes y nuevas de dirty, historial, validación, límites, cancelación, regiones y worker fallido.
- Navegador: PSD/ORA, guardar/abrir, pines, jaula, rotación, keys, bloqueos/carpetas, reproducción y exportaciones GIF/APNG/PNG/ZIP/hoja; nuevos escenarios WebP, recuperación, almacenamiento bloqueado, errores, cancelación y tamaños 320/768/1024.
- Microbenchmark sintético 96×96, píxeles alternados aislados, tolerancia 0 y minSize 2: separación anterior 173.9 ms; nueva 3.1 ms en este entorno. Ambas devuelven 0 regiones. Muestra el caso patológico corregido, no un factor general garantizado.
- WebP de documento de 48 cuadros pasa de 48 renderizados a 1. El documento no vuelve a clonarse hacia el worker para cada cambio de tiempo.

### Pendiente

- Segmentación semántica, huesos con pesos, blend shapes y WebP animado no están implementados; la varita trabaja por color/conectividad.
- Mover codificación final y parsers PSD/ORA a workers con límites de recursos; hoy la codificación final es sincrónica y cancelable solo antes de entrar al codec.
- Aislar parsers ante archivos hostiles y cubrir más variantes de PSD; validar íntegramente payloads/campos opcionales y descompresión interna PNG/PSD/ORA.
- Recuperación simultánea en varias pestañas: agregar propiedad/bloqueo de sesión y resolución de conflictos.
- Recuperar contextos WebGL perdidos; hoy se requiere WebGL2 disponible.
- Liberar assets huérfanos al eliminar capas sin interferir con deshacer.
- Endurecer servidor de desarrollo (rutas, archivos internos y URLs malformadas) si se pretende exponer a una red; producción usa hosting estático.
- Pruebas físicas Android/iOS con proyectos reales y dispositivos de poca memoria.
