# Arquitectura

Aplicación estática de módulos ES nativos, sin compilación obligatoria, backend, cuenta ni servicio externo. WebGL2 dibuja el arte; Canvas2D dibuja controles y codifica WebP. Los codecs locales cubren PSD, ORA, ZIP, GIF y PNG/APNG.

El documento se actualiza por estructura compartida. Assets inmutables por referencia; agregar imágenes no muta documentos de historial. `savedDoc` identifica el estado descargado: deshacer puede volver a marcar cambios pendientes y rehacer hasta esa referencia los limpia.

El viewport mantiene una solicitud de pose en vuelo y agrupa cambios posteriores. Durante reproducción acepta la pose terminada aunque el reloj haya avanzado; pausado exige coincidencia de tiempo. `renderedTime` sincroniza el overlay con el cuadro mostrado. Un cambio de documento invalida la respuesta anterior. El worker recibe un documento sin píxeles solo cuando cambia la referencia; los pedidos de tiempo reutilizan el último documento. Error o timeout rechaza los pendientes y habilita evaluación sincrónica. El renderizador invalida texturas si un mismo ID trae otro asset y elimina texturas que no pertenecen al documento actual; thumbnails usan WeakMap por asset.

Recuperación usa structured clone en IndexedDB, con debounce de un segundo después de cambios. No codifica PNG en cada arrastre. Un banner protege la copia de una sesión anterior hasta recuperarla o borrarla. Recuperar no equivale a descargar un archivo. El navegador puede borrar o rechazar almacenamiento; el editor sigue permitiendo guardar/exportar.

Exportación: `exportPlan` valida opciones y presupuesto; `runExport` captura el documento inicial; el diálogo conserva errores y gestiona AbortController. Cancelación se comprueba entre cuadros y antes del codificador. La etapa final de GIF/APNG/ZIP es sincrónica y no se puede interrumpir a mitad de codificación.

## Verificación

- `npm ci && npm test`: nueve suites del núcleo y regresiones.
- `npx playwright install chromium`: navegador para pruebas.
- En una terminal `npm start`; en otra `npm run test:e2e`.
- `CHROMIUM_PATH=/ruta/al/binario npm run test:e2e` permite usar Chromium instalado.
- CI ejecuta pruebas de núcleo y navegador en pushes/PR. Pages reutiliza ese workflow como requisito previo y luego prueba reproducción contra la URL desplegada. `APP_URL=https://…/emotestudio/ node tests/e2e/playback.cjs` verifica un despliegue existente con datos sintéticos en una sesión aislada.

La referencia completa de desarrollo anterior continúa en `DESARROLLO.md`.
