# Nodos de animación

## Qué son
Un **nodo** es una animación autónoma (p. ej. ojos que abren y cierran) con sus capas, keyframes, duración y fps. Se coloca en la animación general como **instancia**; una misma definición puede tener varias instancias.

## Opciones evaluadas
| Opción | Veredicto |
|---|---|
| Editor visual de cables (grafo) | Descartado: mucha UI, poco valor para animar piezas 2D. |
| Precomps (sub-composición con ámbito de edición) | **Elegida**: modelo conocido (After Effects/Flash), reutiliza capas, pistas y render existentes. |
| Solo copiar capas | No cumple «integrar luego»: no hay una definición única editable. |

## Modelo
- `doc.nodes[id] = { name, duration, fps, loop, layers, folders }`; instancia = capa `kind: 'node'` con `nodeId`, `clip` (tiempos) y `fx` (efectos).
- `evaluateFrame` es recursivo (máx. 8 niveles, sin ciclos). Con efectos o mezcla propia el nodo produce un **grupo** que el renderizador dibuja en un buffer y compone.
- Editar por dentro usa una vista con ámbito (`store.doc`); guardar, copia local y recuperación usan `store.rootDoc`.

## Flujo del usuario
1. Importá o animá las piezas. 2. Elegí la capa y «Capa → nodo». 3. Doble clic para entrar; poné keyframes. 4. «Salir del nodo». 5. En la biblioteca, «＋» coloca instancias en el cuadro actual. 6. En el Inspector ajustá reproducción y efectos (con diamantes de keyframe).

## Límites
- Los efectos se miden en unidades del documento: no escalan con transformaciones de nodos padre.
- Exportar dentro de un nodo exporta ese nodo solo.
- La barra de clip en la línea de tiempo (arrastrar el inicio) no está; el inicio se edita en el Inspector. Los parámetros de efectos animados sí aparecen como filas.
- Un nodo no se elimina mientras tenga instancias.
