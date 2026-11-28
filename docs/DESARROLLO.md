# Desarrollo — Emote Studio

## Arquitectura
- `src/core/`: modelo, animación, deformación (MLS + lattice), pose. Puro, testeable en Node.
- `src/render/`: WebGL2.
- `src/ui/`: paneles y viewport.
- `src/io/`: import PSD/ORA, export GIF/APNG/PNG/ZIP.
- `src/workers/`: cálculo pesado fuera del hilo principal.
- `src/app/`: cableado.

## Evaluación de pose en Worker (etapa 1)
El viewport pide el cuadro a `src/workers/poseWorker.mjs` vía `src/app/poseClient.js`.
Se envía un documento liviano (assets solo `{width, height}`) y se reciben los `Float32Array`/`Uint32Array` por transferencia.
Si el worker no está disponible o falla, cae al cálculo sincrónico en main (`evaluateFrame`).
La exportación sigue usando el cálculo sincrónico (no es interactiva).

Límites actuales:
- El overlay (pines, pivote, malla) se dibuja cuando llega la respuesta del worker. En interacciones muy rápidas puede haber un frame de retraso visual en los controles, no en la geometría final.
- El documento completo (con píxeles) no viaja al worker.

## Etapas 2-5 (touch, onion, timeline, responsivo, WebP)
- **Touch**: HIT dinámico (28 px en touch, 10 en mouse). Pinch de dos dedos para zoom + pan en el viewport.
- **Onion skin**: opción en la barra del visor. Dibuja el cuadro anterior (22 %) y siguiente (15 %) detrás del actual (cálculo sync solo visual).
- **Timeline multi**: Ctrl/Cmd clic alterna, Shift selecciona rango en la fila, Supr borra todos los elegidos, Ctrl+C/V copia y pega keyframes en el tiempo actual.
- **Responsivo**: bajo 900 px los paneles laterales se ocultan y se abren con botones «Capas» / «Inspector» en la barra superior. Timeline más baja.
- **WebP**: export del cuadro actual como WebP (calidad 0.9). El WebP animado completo aún no (requeriría librería de muxing; se puede agregar después).

Límites:
- Onion usa evaluateFrame sincrónico (aceptable porque son solo 2 cuadros extra y solo cuando está activo).
- Multi-selección de keyframes es por fila principalmente; el paste mantiene las filas relativas.
- Layout responsivo es mínimo (no reordena el timeline ni oculta herramientas).
- WebP animado no está; solo still.

## Segmentación (varita + separar regiones)
- `src/core/segment.js`: floodFill por color (tolerancia 0–100), extractRegion, separateRegions. Puro, testeado.
- Herramienta **Varita** (`W`): clic sobre una capa imagen selecciona la región bajo el cursor según la tolerancia del inspector.
- Barra de tolerancia en el inspector (0–80). Botón «Extraer a nueva capa» crea una capa con solo esa región (el resto transparente) y la posiciona correctamente.
- Al importar una imagen plana: pregunta si separar regiones automáticamente (usa la misma tolerancia, máximo 16 partes).
- Overlay: rectángulo azul punteado sobre la selección de varita.

Límites:
- No es segmentación semántica (no sabe qué es un ojo). Solo color + conectividad.
- Bordes antialiased necesitan tolerancia media; tolerancia alta puede unir zonas no deseadas.
- La separación automática descarta regiones chicas (<64 px) y limita a 16.
- La selección de varita se pierde al cambiar de capa o al extraer.


## Performance mobile
- DPR limitado: 1.5 en touch, 2 en desktop (evita fill-rate excesivo).
- Evaluación de pose throttleada con requestAnimationFrame (un frame por ciclo).
- Malla por defecto más gruesa en touch (meshCell 24 vs 16) → menos vértices.
- Onion skin completo solo en desktop; en touch se omite el pass extra (sigue disponible el checkbox pero es más liviano).
- Compatible con GitHub Pages (app 100 % estática).

Límites: en dispositivos muy bajos el MLS con muchas capas y pines sigue siendo el cuello de botella principal. El worker ayuda, pero la cantidad de geometría manda.

## Actualización de fiabilidad (2026-11-28)

El worker ahora conserva el documento liviano entre cuadros; el visor limita solicitudes en vuelo y tiene timeout/fallback. La separación produce hasta 16 regiones disjuntas y conserva detalles en una capa residual. El layout móvil incluye una banda de archivo horizontal, acciones de exportación visibles y reencuadre al redimensionar. Ver ARCHITECTURE.md y CHANGELOG.md para contratos, límites y pruebas actuales.
