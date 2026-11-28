# Mapa de módulos

| Módulo | Responsabilidad y API pública | Consume |
|---|---|---|
| `src/core` | Documento inmutable (`docModel`), pistas (`anim`), pose (`pose`), selección (`pick`), segmentación (`segment`), historial | Otros archivos públicos del núcleo; sin DOM |
| `src/app/store.js` | `Store`: documento, selección, tiempo, historial y notificaciones; `markSaved()` registra la referencia descargada | `core/history` |
| `src/app/poseClient.js` | `createPoseClient()`, `lightDoc()`: cálculo de pose y fallback ante errores | Worker de pose |
| `src/app/main.js` | Composición, archivos, recuperación, reproducción y acciones; no lógica de deformación | APIs públicas de core, io, render y ui |
| `src/workers` | Evaluación de pose; conserva documento liviano entre cuadros | `core/pose` |
| `src/render` | `GlRenderer`: dibujo WebGL2 y lectura RGBA | `io/pixels` |
| `src/io` | Importar PSD/ORA, guardar/validar `.emote`, planificar/exportar animación, recuperación IndexedDB | core, codecs en vendor |
| `src/ui` | Paneles, visor, timeline, ayuda, exportación y utilidades DOM | Store inyectado y APIs públicas de core/io/render |

`recovery.js` expone `readRecovery`, `writeRecovery`, `clearRecovery`. No depende de UI ni del Store. `exportPlan` calcula rango, dimensiones y memoria antes de renderizar. `validateProject` valida archivos y copias locales antes de reemplazar el documento activo.
