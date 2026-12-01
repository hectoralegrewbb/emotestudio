# Emote Studio

Animador 2D de **emotes** por capas con **malla deformable** (pines tipo marioneta y jaula), transparencia real y exportación a **GIF**, **APNG**, **PNG transparente**, secuencia ZIP y hoja de sprites. Corre en el navegador, sin instalar nada ni compilar.

## Arrancar
```bash
npm install        # solo para regenerar vendor/ y correr los tests
npm run vendor     # (opcional) vuelve a empaquetar ag-psd, fflate y gifenc en vendor/
npm start          # http://localhost:5174  (PORT=xxxx para otro puerto)
npm test           # pruebas del núcleo (Node, sin navegador)
```
Pruebas con navegador (Playwright + Chromium): `node tools/makeFixtures.mjs` y luego `node tests/e2e/importExport.cjs` / `tests/e2e/tools.cjs` con el servidor andando.

## Flujo de trabajo
1. En **Medibang** o **Krita** dibujá cada pieza en su propia capa (ojos, boca, pelo, cuerpo, accesorios) y agrupá lo que se mueve junto.
2. Guardá como **PSD** (Medibang: *Guardar como → PSD*; Krita: PSD u **ORA** — *Archivo → Exportar → OpenRaster*). Los `.mdp` y `.kra` no se leen directo.
3. **Importar PSD / ORA…** Los grupos pasan a ser capas vacías ✛ (padres). Se respetan visibilidad, opacidad, *Multiplicar / Trama / Añadir*, máscaras de capa y capas recortadas (se «hornean» al importar).
4. Elegí una capa y animala (ver abajo). Reproducí con `Espacio`.
5. **Exportar…** → formato y tamaño → descarga.

## Herramientas (atajo)
| | |
|---|---|
| Mover `V` | arrastra la capa (o la cruz del pivote de una capa vacía) |
| Rotar `R` / Escalar `S` | alrededor del pivote; `Shift` rota de a 15° |
| Pivote `P` | mueve el centro de giro |
| Pines `N` | clic sobre la malla = pin nuevo (ancla); arrastrá un pin para deformar; `Alt`+clic o clic derecho lo borra |
| Jaula `L` | activá la jaula en el panel derecho y arrastrá los nodos |

Con **Auto-key** activado, cada arrastre crea un keyframe en el cuadro actual (y ancla el reposo en el cuadro 0). La línea de tiempo muestra una fila por propiedad, pin y nodo de jaula: arrastrá keyframes, doble clic crea uno, `Supr` borra, y el desplegable cambia el *easing* (incluye **Rebote** y **Escalón**).

**Modificadores** (la parte «nodos» procedural): *Onda* suma un balanceo periódico perfecto a cualquier propiedad (incluida la posición de un pin); *Seguir con retraso* copia el movimiento de otra capa (pelo, antenas). **Preajustes** de animación rápida (latido, rebote, balanceo, flotar, sacudida, parpadeo). **Partículas**: corazones, brillos, gotas… en bucle perfecto.

## Organizar y proteger capas
- **Candado 🔒** por capa: una capa bloqueada no se mueve, deforma ni se elige con el clic (el clic la «atraviesa» y toma la de atrás), ni se editan sus keyframes. Se sigue pudiendo ver y reproducir.
- **Carpetas 📁**: `+ Carpeta` (si hay una capa elegida, entra en ella). Arrastrá capas o carpetas a una carpeta; se pliegan, se ocultan 👁 y se **bloquean** 🔒 completas (también anidadas). Las carpetas solo organizan: para mover un conjunto junto usá un *padre* (capa ✛).
- **Aislar**: bloquea todas las capas menos la elegida; **Soltar todo** desbloquea todo.
- **Color de fondo**: selector de color junto al menú de fondo (solo vista previa, no se exporta; se recuerda). El marco, la malla, la caja y el pivote se dibujan con doble trazo para distinguirse sobre cualquier color.

## Exportación y transparencia
- **PNG / APNG / secuencia / hoja**: RGBA 8 bits con alfa completo (sin canvas intermedio: lo que ves es lo que sale).
- **GIF**: la transparencia es de 1 bit (limitación del formato). Los bordes suaves se mezclan con el «color de borde»: elegí el color del fondo donde se va a ver el emote. Paleta global (sin parpadeo) y retardo exacto promediado a los fps del documento.
- Todo se renderiza con *supersampling* (×2 por defecto) y se reduce con filtro de caja en espacio premultiplicado.

## Estructura
```
src/core     modelo y lógica pura (sin DOM): anim, mesh, deform, skeleton, pose, docModel, pick, presets, history
src/render   glRenderer.js (WebGL2, alfa premultiplicado, mezclas normal/multiplicar/trama/añadir)
src/io       png/apng, gif, pixels, exporter, importers (PSD/ORA), project (.emote)
src/ui       viewport, layerPanel, inspector, timeline, exportDialog, sprites
src/app      main, store, demo
tests        node tests/*.test.mjs  (+ tests/e2e con Playwright)
```
`evaluateFrame(doc, t)` es una función pura: documento + tiempo → geometría. El renderizador, el visor y el exportador la comparten, así que lo que ves en pantalla es exactamente lo que se exporta.

## Límites conocidos
- No hay editor de nodos visual con cables. Hay **nodos de animación** (sub-composiciones reutilizables, ver `docs/NODOS.md`) y modificadores apilados por capa.
- Nodos: los efectos se miden en unidades del nodo/documento y no escalan con transformaciones externas; exportar estando dentro de un nodo exporta ese nodo solo.
- La deformación es por pines (MLS) y jaula; no hay huesos con pesos ni mezcla de formas (*blend shapes*) tipo Live2D.
- Capas de texto, ajustes y objetos inteligentes de PSD se importan solo si traen píxeles; los modos de mezcla soportados son Normal, Multiplicar, Trama y Añadir.
- No exporta WebP animado (el navegador no trae codificador); usá APNG o GIF.
- Copia automática local tras las ediciones: se recupera con **Recuperar copia** y se elimina con **Borrar copia local**. También guardá el proyecto (`Ctrl+S`, archivo `.emote`) para conservarlo fuera del navegador.

## Mejoras de fiabilidad

**Ayuda** dentro del editor explica el flujo completo y cómo destrabar errores. La interfaz deja Capas, Inspector y Exportar accesibles en móvil. PNG/WebP exportan un solo cuadro; GIF/APNG/ZIP/hoja validan rango y memoria antes de trabajar. Podés cancelar durante el renderizado y reintentar si falla. La codificación final es sincrónica.

Ver [mapa de módulos](docs/PROJECT_MAP.md), [arquitectura y pruebas](docs/ARCHITECTURE.md), [diseño](docs/DESIGN_SYSTEM.md), [datos y límites](docs/SECURITY.md) y [cambios y pendientes](docs/CHANGELOG.md).
