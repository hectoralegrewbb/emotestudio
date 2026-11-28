# Datos y validación

| Dato | Ubicación | Lectura | Retención y eliminación |
|---|---|---|---|
| Documento, arte y animación | Memoria del navegador | Editor, worker sin píxeles, renderizador y exportador | Hasta cerrar/reemplazar; historial mantiene hasta 200 referencias |
| Copia automática única | IndexedDB `emotestudio.recovery`, store `projects`, key `latest` | Funciones públicas de recuperación; editor tras acción del usuario | Hasta reemplazo por ediciones posteriores o «Borrar copia local» / datos del sitio |
| Fondo y preferencias de exportación | localStorage `emotestudio.bg`, `emotestudio.export` | Vista y diálogo de exportación | Hasta reemplazarlas o borrar datos del sitio |
| `.emote` y archivos exportados | Descargas elegidas por el navegador | Usuario y aplicaciones que abra explícitamente | El usuario administra los archivos descargados |
| Clipboard de keyframes | Memoria del Store | Timeline | Hasta sobrescribir o cerrar la pestaña; no se usa el portapapeles del sistema |

No se agregan autenticación, tokens, fetch de datos ni cargas a servidores. La app no registra el contenido de archivos ni credenciales en consola. Los textos importados se insertan mediante textContent/nodos de texto.

Se valida versión, dimensiones, fps, duración, assets y sus píxeles, IDs únicos, referencias de imágenes, mallas, keyframes, partículas y ciclos de jerarquía al abrir `.emote` o recuperar. El ZIP limita cantidad y tamaños declarados antes de descomprimir; imágenes verifican cabecera/dimensiones antes de decodificar. Límites de trabajo: archivos 128 MB, dimensión 8192 px, assets 64 megapíxeles acumulados, imágenes planas/segmentación 16 megapíxeles. No sustituye un parser aislado para contenido hostil; ver pendientes en CHANGELOG.

Exportación: máximo 600 cuadros por operación, ancho 8–2048, suavizado 1–4, dimensiones resultantes hasta 8192, presupuesto estimado 192 MiB. Verificación adicional del límite de textura real de la GPU. El presupuesto es una estimación conservadora de buffers, no una garantía del consumo total del proceso.

No existe backend que requiera validación de servidor. `serve.mjs` es servidor local de desarrollo, no servidor de producción.
