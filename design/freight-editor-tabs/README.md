# Editor de fletes · cuatro pasos

Diseño y documentación de la página `T15 · Editor de fletes — 4 pasos` de Penpot. Nació para T15 / S14 de `odd/tasks/finance-ui-roadmap.md` como cuatro pestañas y se actualizó para reflejar el editor vigente con `StepSlider`, los campos actuales de combustible y las categorías nuevas de gastos y abonos.

## Fuente y tableros

Archivo de Penpot: **Nuevo Archivo 1** (`http://localhost:9001/`), página `T15 · Editor de fletes — 4 pasos`. La página `Page 1` conserva los diseños previos sin cambios.

La página contiene 16 tableros nativos, con texto y formas editables, agrupados en cuatro filas:

- Crear un flete y editar un flete.
- Móvil (390 px) y escritorio (1440 px).
- Cuatro estados activos: `Datos del flete`, `Combustible y odómetro`, `Gastos del flete` y `Abonos del flete`.

`penpot-boards.js` documenta y reproduce esos tableros en una página vacía mediante la API de extensiones de Penpot. Se generó con Penpot 2.18; no forma parte del runtime de la aplicación. Los valores de ejemplo son sintéticos y no corresponden a datos de producción.

## Decisiones de interfaz

- Se mantiene la identidad visual existente: Roboto, fondo gris claro, tarjetas blancas con borde, azul primario y botones nativos. La hoja `design/system.md` describe los tokens y componentes que la implementación debe respetar.
- El editor usa un `StepSlider`: indicador «Paso N de 4», controles anterior/siguiente de 48 px, pista horizontal desplazable con pasos clicables (la vista móvil muestra los pasos que caben desde el activo) y barra de progreso. En escritorio los cuatro pasos quedan a la vista; en móvil la pista se desplaza y los objetivos táctiles miden al menos 48 px.
- El paso activo se distingue con fondo azul, número en círculo azul oscuro y texto blanco en negrita; los inactivos tienen fondo blanco, borde gris, número en círculo gris claro y texto oscuro. La selección no depende solo del color.
- Cada paso muestra un único grupo de contenido del flete: datos generales y observaciones; odómetros, rendimiento y cargas de combustible con fecha de carga, número de guía, método de pago (incluido `Shell (crédito)`), litros y monto; gastos y abonos con `Selecciona una categoría` como opción deshabilitada, `Otros` con descripción de 1 a 120 caracteres y las categorías de abono vigentes, incluida `Combustible (efectivo)`.
- Las acciones `Guardar avance` y `Terminar flete` permanecen visibles fuera del contenido de cada paso: en la cabecera de escritorio y en el pie fijo móvil. Su disponibilidad depende de las reglas actuales de borrador, terminado y faltantes.
- Las pantallas de edición muestran contenido de ejemplo. Un flete terminado sigue siendo de solo lectura y la interfaz debe explicar por qué no se puede editar sin inventar nuevas acciones en el prototipo.
- Los pasos son un cambio de vista dentro del editor, no destinos de la navegación principal ni un segundo nivel de rutas. Al cambiar de paso no se pierde lo escrito, y un error de validación lleva el foco al paso que contiene el campo pendiente.
- La barra superior de escritorio muestra `GestionaTuRuta` y los accesos vigentes: `Menú inicio`, `Ver mis fletes`, `Ver mis gastos`, `Créditos` y `Utilidad`.

## Límites del prototipo

Los tableros describen jerarquía, ubicación de controles, estados activos y recorrido esperado entre pasos. No sustituyen la validación funcional de persistencia, borradores, flete terminado, confirmaciones, teclado ni lectores de pantalla. La implementación conserva las reglas existentes y se verifica con pruebas unitarias y E2E.
