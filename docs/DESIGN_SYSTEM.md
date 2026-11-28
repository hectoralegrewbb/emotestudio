# Diseño del editor

Tokens existentes de `styles.css`: fondo `--bg`, superficies `--panel` / `--panel2`, texto `--text` / `--muted`, acciones `--accent` / `--accent2`, keyframes `--key`, errores `--bad`. Se mantienen tema, nombres y paneles.

- Escritorio: capas, visor e inspector; timeline inferior.
- Hasta 900 px: paneles superpuestos limitados al workspace; accesos Capas / Inspector / Exportar visibles. Archivo y proyecto en banda horizontal.
- 320 px: controles táctiles de al menos 2.75 rem; bandas de herramientas desplazables sin desbordamiento de página.
- Timeline de altura fluida con barra horizontal. El visor se reencuadra al cambiar tamaño de ventana.
- Estados hover, active, disabled, foco visible y feedback de operaciones. Transiciones 180 ms, deshabilitadas con `prefers-reduced-motion`.
- Diálogos con nombre accesible, foco contenido, Escape y devolución del foco. Los atajos de edición se suspenden dentro de diálogos.
- Ayuda local con recorrido de importación → selección → animación → revisión → guardado/exportación y recuperación de errores.
