# Guía rápida — Emote Studio

## 1. Preparar el arte
- Una **capa por pieza** que se mueva distinto: ojos abiertos, ojos cerrados, boca, flequillo, pelo trasero, cuernos, accesorios, mejillas, brillos.
- Mantené las piezas completas aunque queden tapadas (el flequillo con su parte oculta, el pelo detrás de la cara): al deformar no se ven huecos.
- Agrupá lo que se mueve junto (cabeza = cara + ojos + boca + pelo). Los grupos del PSD se importan como capas vacías ✛ que mueven a todos sus hijos.
- Guardá como PSD (Medibang / Krita) u ORA (Krita).

## 1 bis. Trabajar cómodo en una capa
Bloqueá lo que no querés tocar con el candado 🔒 del panel de capas (o **Aislar** para bloquear todo menos la capa elegida). Metelas en **carpetas** para bloquear u ocultar un conjunto de una vez. Si el fondo se confunde con tu arte, cambialo con el selector de color de la esquina del visor.

## 2. Animar
1. Elegí una capa. En el panel derecho: **Preajuste** para una animación rápida, o usá las herramientas.
2. **Mover / Rotar / Escalar** con *Auto-key* activo crea keyframes en el cuadro actual. Cambiá de cuadro con la línea de tiempo o `←` `→`.
3. **Pivote**: poné el centro de giro donde corresponde (el cuello para la cabeza, la base de una oreja).
4. **Pines**: para pelo, orejas, colitas. Poné 2–3 pines como anclas en la raíz y uno en la punta; en otro cuadro arrastrá el de la punta. Lo no movido queda fijo. *Modo rígido* conserva el tamaño; *similitud* permite estirar. *Localidad* alta = la deformación se concentra cerca del pin.
5. **Jaula**: activala en una capa y arrastrá nodos para estirar ojos, achatar mejillas o curvar un flequillo.
6. **Parpadeo**: dos capas (ojos abiertos / cerrados) con keyframes de opacidad en *Escalón* (hold): `1/0` y `0/1`.
7. **Modificadores**: Onda (balanceo periódico) y Seguir con retraso (pelo que llega después de la cabeza).
8. **Partículas**: *+ Partículas…* agrega corazones, brillos o gotas; ajustá cantidad, dirección y vida. Forman un bucle perfecto.
9. Para un **bucle perfecto**, el último keyframe no hace falta repetirlo: con *Bucle* activo la animación vuelve sola al primero.

## 3. Exportar
**Exportar…** elige formato, tamaño (28–512 px o libre), suavizado, rango de cuadros y, para GIF, el color de borde. Tras exportar ves una vista previa sobre damero y el peso del archivo. Revisá el límite de peso y de tamaño de tu plataforma.
- **APNG / PNG**: transparencia completa.
- **GIF**: transparencia de 1 bit; usá el color de fondo donde se verá.
- **Secuencia ZIP**: un PNG transparente por cuadro para usar en otro programa.

## 4. Atajos
`Espacio` reproducir · `←/→` cuadro · `Inicio/Fin` · `V R S P N L` herramientas · `Ctrl+Z/Y` deshacer/rehacer · `Ctrl+S` guardar · `Supr` borra el keyframe elegido · rueda: zoom · botón central o clic derecho y arrastrar: mover la vista.

## Recuperar y resolver problemas

La copia local se actualiza aproximadamente un segundo después de terminar una edición. Al volver, usá **Recuperar** en el aviso o **Recuperar copia** en la barra; **Borrar copia local** elimina esa copia. Si el navegador bloquea almacenamiento, descargá el archivo .emote. La copia local no se comparte entre navegadores y no reemplaza guardar un archivo.

**Ayuda** abre un recorrido completo dentro del editor. Si no podés mover una pieza, revisá su candado y el de su carpeta. Si una exportación supera memoria, reducí tamaño, suavizado o rango. El error permanece visible y permite reintentar; podés cancelar durante el renderizado. WebP y PNG usan el cuadro actual. En móvil, desplazá la banda de Archivo para acceder a Guardar, Abrir, Ayuda y Recuperar. Exportar queda visible.
