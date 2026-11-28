# Cambios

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
