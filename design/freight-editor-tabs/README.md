# Editor de fletes · cuatro pestañas

Diseño para T15 / S14 de `odd/tasks/finance-ui-roadmap.md`, creado en Penpot local antes de implementar el cambio en la aplicación.

## Fuente y tableros

Archivo de Penpot: **Nuevo Archivo 1** (`http://localhost:9001/`), página `T15 · Editor de fletes — 4 pestañas`. La página original `Page 1` conserva los diseños previos sin cambios.

La página nueva contiene 16 tableros nativos, con texto y formas editables, agrupados en cuatro filas:

- Crear un flete y editar un flete.
- Móvil (390 px) y escritorio (1440 px).
- Cuatro estados activos: `Datos del flete`, `Combustible y odómetro`, `Gastos del flete` y `Abonos del flete`.

`penpot-boards.js` documenta y reproduce esos tableros en una página vacía mediante la API de extensiones de Penpot. Se generó con Penpot 2.18; no forma parte del runtime de la aplicación. Los valores de ejemplo son sintéticos y no corresponden a datos de producción.

## Decisiones de interfaz

- Se mantiene la identidad visual existente: Roboto, fondo gris claro, tarjetas blancas con borde, azul primario y botones nativos. La hoja `design/system.md` describe los tokens y componentes que la implementación debe respetar.
- En móvil las pestañas forman una matriz de dos columnas por dos filas. Cada objetivo táctil mide al menos 48 px de alto para que los nombres completos tengan espacio. En escritorio se muestran en una sola fila de cuatro columnas.
- La pestaña activa se distingue con fondo azul y texto blanco en negrita; las inactivas tienen fondo blanco, borde y texto oscuro. La selección no depende solo del color.
- Cada pestaña muestra un único grupo de contenido del flete. Los campos de datos, las cargas de combustible con método y odómetro, los gastos y los abonos conservan la terminología actual.
- Las acciones de guardado y terminado permanecen visibles fuera del contenido de cada pestaña. En móvil se apilan; en escritorio se muestran en fila. Su disponibilidad depende de las reglas actuales de borrador, terminado y faltantes.
- Las pantallas de edición muestran contenido de ejemplo. Un flete terminado sigue siendo de solo lectura y la interfaz debe explicar por qué no se puede editar sin inventar nuevas acciones en el prototipo.
- Las pestañas son un cambio de vista dentro del editor, no destinos de la navegación principal ni un segundo nivel de rutas. Al cambiar de pestaña no se pierde lo escrito, y un error de validación lleva el foco a la pestaña que contiene el campo pendiente.

## Límites del prototipo

Los tableros describen jerarquía, ubicación de controles, estados activos y recorrido esperado entre pestañas. No sustituyen la validación funcional de persistencia, borradores, flete terminado, confirmaciones, teclado ni lectores de pantalla. La implementación conserva las reglas existentes y se verifica con pruebas unitarias y E2E.
