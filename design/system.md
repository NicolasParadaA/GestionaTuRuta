# Sistema de diseño · GestionaTuRuta

La interfaz usa React 19, Tailwind CSS v4 y **PrimeReact 10** con el tema **Lara Light Blue** y **PrimeIcons**. No hay tokens MD3, variables de color propias ni `@theme`: las pantallas usan únicamente valores nativos de Tailwind y componentes/estilos nativos de PrimeReact. `Frontend/src/index.css` solo carga Tailwind, el tema de PrimeReact, PrimeIcons, Roboto (self-hosted) y reglas base mínimas de accesibilidad.

La referencia visual es la paridad con los diseños Penpot/Stitch: fondo gris claro, tarjetas blancas con borde, azul primario, tipografía Roboto, y barra superior horizontal en escritorio con encabezados locales por pantalla en móvil. Sin clases arbitrarias con corchetes (`[...]`), sin variables CSS crudas (`bg-(--...)`), sin tokens `--md-*` ni `@theme` personalizado, y sin dependencias nuevas.

La identidad visible es el `username` de la sesión autenticada: Inicio saluda «Hola, {username}» y no muestra placeholders de conductor, camión ni patente. «Cerrar sesión» aparece únicamente en Inicio (móvil y escritorio) y pide confirmación en un diálogo antes de cerrar la sesión. El período local se sigue usando en los subtítulos de fletes y gastos.

## Color · clases nativas de Tailwind

| Rol | Clases | Uso |
| --- | --- | --- |
| Fondo de la app | `bg-gray-50` | Fondo general |
| Superficie | `bg-white` | Tarjetas, encabezados, listas y campos |
| Texto principal | `text-gray-900` | Títulos, valores, etiquetas |
| Texto secundario | `text-gray-600` | Ayudas, descripciones, metadatos |
| Texto de apoyo | `text-gray-500` | Contadores, rótulos pequeños, leyendas |
| Borde de tarjeta | `border-gray-200` | Tarjetas, listas y divisores |
| Borde de campo | `border-gray-300` | Inputs nativos y `<select>` |
| Primario | `bg-blue-600`, `hover:bg-blue-700`, `text-white` | Acción principal, tarjeta de Inicio, paso activo y chips activos |
| Primario suave | `bg-blue-50`, `text-blue-700` | Destino activo de la barra superior y badge «En ruta» |
| Sobre primario | `text-blue-100` | Texto de ayuda sobre `bg-blue-600` |
| Foco de campo nativo | `focus:border-blue-600`, `focus:ring-2`, `focus:ring-blue-100` | `<select>` nativo |
| Badge «En borrador» | `bg-gray-200 text-gray-700` | Badge de estado en tarjetas y formulario |
| Badge «Completado» | `bg-gray-100 text-gray-600` | Badge de estado en tarjetas y formulario |
| Crédito pendiente / pagado | `bg-amber-50 text-amber-700` / `bg-green-50 text-green-700` | Estado en tarjetas de Créditos |
| «Pendiente de sincronizar» | `border-amber-200 bg-amber-50 text-amber-800` | Cambios locales aún no sincronizados |
| Barra sin conexión / servidor | `border-amber-200 bg-amber-50 text-amber-900` / `border-red-200 bg-red-50 text-red-900` | Aviso global de conexión |
| Barra pendiente / sincronizando | `border-blue-200 bg-blue-50 text-blue-900` | Cola local y sincronización en curso |
| «Por revisar» | `text-amber-700` | Marca manual de un gasto; solo se muestra en «Movimientos registrados» y no afecta totales, filtros ni bloqueos |
| Peligro | `severity="danger"` de PrimeReact; `text-red-600` | Eliminar y saldo negativo |
| Bloque anidado | `bg-gray-50` | `Carga`, `Abono` y `Gasto` dentro de una tarjeta |
| Estado vacío | `border-dashed border-gray-300 bg-white` | Listas vacías |

Los botones usan el estilo nativo de PrimeReact: primario por defecto, `outlined` para acciones de agregar, `text` para enlaces de acción y `severity="danger"` para eliminar. Los enlaces con apariencia de botón usan clases nativas de Tailwind. No se sobreescriben colores con variables crudas ni clases arbitrarias.

Las tarjetas y superficies no usan sombras; el único `focus:shadow-md` es el indicador de foco del enlace «Saltar al contenido».

## Tipografía

Roboto se sirve localmente en pesos 400, 500 y 700. Se usan las utilidades tipográficas nativas de Tailwind:

| Uso | Clases |
| --- | --- |
| Título de página en escritorio | `text-2xl font-semibold text-gray-900` |
| Título de página en móvil | `text-xl font-semibold text-gray-900` |
| Saludo de Inicio | `text-2xl font-semibold text-gray-900` |
| Título de tarjeta o sección | `text-base font-semibold text-gray-900` |
| Texto de párrafo o ayuda | `text-sm text-gray-600` |
| Etiqueta de campo | `text-sm font-medium text-gray-900` o `text-xs leading-none font-medium text-gray-900` en filas compactas |
| Metadato o leyenda | `text-xs font-medium text-gray-500` |
| Monto o valor destacado | `text-sm font-semibold tabular-nums`, `font-mono text-sm font-medium tabular-nums` o `text-3xl font-bold tracking-tight tabular-nums` en el resumen mensual |
| Título de fila condensada | `text-xs font-medium text-gray-600` |

## Geometría, espaciado y objetivos táctiles

Se usa la escala por defecto de Tailwind, sin valores arbitrarios:

- **Contenedor de escritorio**: `mx-auto max-w-6xl` con `px-6` y `py-8`.
- **Barra superior**: `h-16` (64 px), borde inferior `border-gray-200`, fondo `bg-white`.
- **Radios**: `rounded-md` (6 px) en controles, tarjetas de resumen, listas y bloques; `rounded-lg` (8 px) en bloques anidados; `rounded-xl` (12 px) en tarjetas de pantalla y secciones del formulario; `rounded-full` en badges y chips de filtro.
- **Campos y botones móviles**: `h-12`/`min-h-12` (48 px) en campos, botones de acción, enlaces de volver, controles de paso, chips y acciones de tarjeta.
- **Área táctil de móvil**: la regla de **48 px** aplica a los controles táctiles de móvil y a las acciones de las pantallas móviles (`min-h-12`, enlaces de volver `min-w-12`, controles de paso anterior/siguiente y botones de paso, chips, botones fijos y ConfirmDialog). Las pruebas E2E miden 48 px en esos controles.
- **Controles compactos de escritorio**: las filas condensadas de Gasto/Abono, sus campos y botones de eliminar usan alturas nativas menores (`min-h-8`, `min-h-10`, `lg:min-h-10`, `min-h-11`). La barra superior usa `px-3 py-2` en sus enlaces. No son objetivos táctiles primarios y no se fuerzan a 48 px.
- **Separación**: `gap-3`/`gap-4` en móvil y `gap-6` en escritorio; `p-4` en tarjetas móviles y `lg:p-6` en escritorio.
- **Grillas**: Inicio en `lg:grid-cols-12` (accesos y secciones mensuales a ancho completo alineados con la cabecera; con «Para retomar» la fila superior usa 8+4); Mis fletes y Fletes terminados en una sola columna con máximo 4 cards por página; Mis gastos en `lg:grid-cols-12` (resumen en 4 y movimientos en 8, con 6 movimientos por página en escritorio para aprovechar el alto de la columna sin generar scroll adicional); editor de flete en una columna con un slider horizontal por pasos (riel de pasos desplazable en móvil y una fila en escritorio) y un solo panel visible a la vez; campos internos en `sm:grid-cols-2`.

## Layout responsive

### Escritorio (`lg`, 1024 px y más)

- `TopBar` visible: marca «GestionaTuRuta» y `<nav aria-label="Navegación principal">` con los destinos generales (`Menú inicio`, `Ver mis fletes`, `Ver mis gastos`, `Créditos`, `Utilidad`, más `Usuarios` solo para administradores); no muestra identidad ni patente. Cada destino antepone su icono PrimeIcons (`pi-home`, `pi-truck`, `pi-receipt`, `pi-credit-card`, `pi-chart-line`, `pi-users`) con `aria-hidden="true"`, por lo que el nombre accesible sigue siendo solo el texto del enlace. «Nuevo flete» no vive en la navegación: se abre desde la tarjeta de acción de Inicio.
- «Cerrar sesión» vive únicamente en el encabezado de Inicio (botón compacto en móvil y botón con texto en escritorio) y pide confirmación antes de cerrar.
- El destino activo usa `NavLink` con `aria-current="page"` y se pinta con `bg-blue-50 text-blue-700`.
- No hay rail lateral ni barra inferior fija.
- `Main` centra el contenido con `max-w-6xl` y padding de escritorio.
- Las pantallas muestran su título de escritorio dentro del contenido; los encabezados móviles quedan ocultos con `lg:hidden`.
- Los encabezados de Mis fletes y Mis gastos muestran subtítulos dinámicos con el período local; en Mis gastos el resumen mensual va a la izquierda y la lista de movimientos a la derecha, con 6 filas por página en escritorio para rellenar el alto disponible sin sumar scroll y 4 en móvil.
- «Fletes terminados» muestra en su encabezado de escritorio un `Volver atrás` de 48 px (`min-h-12 min-w-12`) que retrocede en el historial del router o usa `/fletes` como respaldo; «Mis fletes» de escritorio no lo muestra.

### Móvil (menos de `lg`)

- No hay navegación global fija; cada pantalla muestra su encabezado blanco con borde inferior y, cuando corresponde, enlace de volver de 48 px.
- Mis fletes y Mis gastos muestran cabecera fija con volver, título y contador/período; Mis fletes conserva sus chips de filtro y la Papelera, con «Ver fletes terminados» envuelto alineado a la izquierda en el mismo grupo de filtros, y ya no muestra pestañas locales `Nuevo flete`/`Ver mis fletes` ni el CTA «Nuevo flete» del encabezado. Mis gastos ubica sus filtros combinables en el contenido y su acción principal fija al pie.
- Inicio móvil muestra la tarjeta de acceso `Créditos` hacia `/creditos`, además de `Nuevo flete`, `Ver mis fletes`, `Ver mis gastos` y `Utilidad`; la barra superior de escritorio incluye el mismo destino.
- Mis gastos tiene una acción principal fija al pie (`Anotar gasto en flete`); Nuevo/Editar flete tiene las acciones fijas al pie (Guardar avance y terminar/reabrir). Mis fletes no tiene pie fijo.
- El contenido de cada pantalla usa `px-4` y `py-4`/`py-6`; el editor del flete muestra el slider horizontal por pasos con riel desplazable en móvil y el panel activo debajo, con las acciones de guardado y término fijas al pie.

## Componentes

### Shell, navegación y enlaces

- `Link`/`NavLink` reales para todas las rutas; los enlaces con apariencia de botón usan clases nativas de Tailwind.
- La tarjeta principal de Inicio usa `rounded-md bg-blue-600 p-4 text-white hover:bg-blue-700` con iconos `pi`; los accesos secundarios son tarjetas blancas con borde `border-gray-200`.
- El enlace «Saltar al contenido» es el primer foco, oculto visualmente con `sr-only` y visible con `focus:not-sr-only` en la esquina superior izquierda.

### Campos y formularios

- `InputText` y `InputTextarea` de PrimeReact con `className="h-12 w-full min-w-0"`; los campos compactos de las filas condensadas usan `min-h-10 w-full min-w-0`. El textarea usa `field-sizing-content min-h-20 w-full`.
- Controles nativos cuando corresponde: `<input type="date">`, `<input type="time">`, `<textarea>` y `<select>` con clases estándar de Tailwind y foco `focus:border-blue-600 focus:ring-2 focus:ring-blue-100`.
- Cada campo conserva `<label htmlFor>`; los grupos dinámicos usan `<fieldset>` y `<legend>` con nombres `Carga N`, `Abono N` y `Gasto N`.
- Las filas condensadas de escritorio llevan `aria-label` en sus campos (`Categoría del gasto`, `Monto del gasto`, `Categoría del abono`, `Descripción del abono Otros`, `Monto recibido`) y en el botón de eliminar (`Eliminar gasto N`, `Eliminar abono N`).
- Cada carga de combustible incluye `Fecha de carga` (fecha real no futura), `Número de guía` (texto obligatorio de 1 a 40 caracteres, único dentro del flete) y `Método de pago` con la opción deshabilitada y preseleccionada `Selecciona el método de pago` más `Efectivo`, `Shell (crédito)` y `Copec (crédito)`; `Falta especificar` queda solo como texto de dato faltante en alertas y filtros. Los errores de fila usan `Fecha inválida`, `Máximo 40 caracteres` y `Guía duplicada`; guardar o terminar se bloquea con alertas que nombran la fecha, la guía o la guía duplicada.
- En gastos y abonos nuevos, el selector de categoría parte con la opción deshabilitada y preseleccionada `Selecciona una categoría`; las opciones de abono son `Peajes`, `Repuestos`, `Alimentación`, `Pasajes`, `Combustible (efectivo)` (`fuel`) y `Otros`, mientras que gastos conserva `Peajes`, `Repuestos`, `Alimentación`, `Pasajes` y `Otros` (sin ofrecer `Combustible (efectivo)`). Un borrador con contenido sin categoría real bloquea el guardado y enfoca el selector con `Selecciona una categoría para el gasto` o `Selecciona una categoría para el abono`. Al elegir `Otros` aparece `Descripción del gasto Otros` o `Descripción del abono Otros`, obligatoria y recortada, con máximo 120 caracteres y ayuda `De 1 a 120 caracteres.`; si está vacía al guardar se muestra `Completa la descripción del gasto Otros` o `Completa la descripción del abono Otros` y el campo queda `aria-invalid`. Los históricos vacíos de gastos se muestran como `Sin descripción` y los abonos históricos sin categoría conservan el placeholder.
- El campo `Valor del flete` aplica formato CLP en vivo con puntos de miles mientras se escribe (`1000000` → `1.000.000`), acepta un valor formateado pegado, guarda el entero crudo y lo vuelve a mostrar agrupado al reabrir o recargar. Los negativos y textos inválidos conservan lo tecleado, muestran sus errores y bloquean el guardado con `Revisa el valor del flete: debe ser un número no negativo.`.
- Los campos `Odómetro inicial (km)`, `Odómetro final (km)` y `Odómetro carga` agrupan miles con puntos es-CL mientras se escribe un entero (`120000` → `120.000`), conservan el cursor, aceptan valores agrupados pegados y guardan el número crudo que se muestra agrupado al reabrir o recargar; los decimales, negativos y textos inválidos se conservan tal como se teclearon.
- `Toneladas` se edita con coma decimal es-CL (`25,25` = 25.250 kg); el punto solo agrupa miles (`1.234,5` = 1.234,5 t). `25.250` se lee como 25.250 toneladas (25.250.000 kg), no como 25,25; la UI muestra el peso en toneladas con dos decimales (`25,25 toneladas`).
- En la fila de carga de escritorio las celdas se alinean arriba (`items-start`): con errores visibles de fecha y guía, la etiqueta y el `<select>` de `Método de pago` siguen alineados con los controles vecinos y conservan `h-12`/48 px; el placeholder `Selecciona el método de pago` queda deshabilitado y el selector se bloquea en fletes terminados.

### Badges de estado

- Badge redondeado `rounded-full px-2 py-0.5 text-xs font-medium` con el estado unificado: `En borrador` (`bg-gray-200 text-gray-700`), `En ruta` (`bg-blue-50 text-blue-700`) y `Completado` (`bg-gray-100 text-gray-600`) solo cuando `finished=true` (aunque falten datos). Con `finished=false`, faltar origen, destino o producto da `En borrador` y tenerlos da `En ruta`; la llegada no completa un flete abierto.
- Aparece en las tarjetas de Mis fletes y Fletes terminados y en el encabezado de Nuevo/Editar flete; cada fila muestra además el indicador rojo `Sin terminar` o verde `Terminado`.
- Los créditos usan el badge de estado `Pendiente` (`bg-amber-50 text-amber-700`) o `Pagado` (`bg-green-50 text-green-700`); los registros con cambios locales muestran `Pendiente de sincronizar` (`border-amber-200 bg-amber-50 text-amber-800`).

### Chips de filtro

- Grupo `role="group"` con `aria-label` (`Filtrar fletes`, `Filtrar gastos` o `Filtrar créditos por estado`), chips `rounded-full px-3 text-xs font-medium` con `aria-pressed`.
- Chip activo: `bg-blue-600 text-white`. Chip inactivo: `border border-gray-300 bg-white text-gray-600 hover:bg-gray-50`. En móvil miden `min-h-12`.
- Mis fletes filtra los pendientes por estado (`Todos`, `En borrador`, `En ruta`); «Completados» ya no es un chip: los fletes terminados viven en `Fletes terminados` (`/fletes/terminados`), accesible con el botón `Ver fletes terminados` desde `/fletes`, que comparte la fila de chips en escritorio alineado a la izquierda y envuelve alineado a la izquierda en móvil, y esa pantalla no muestra chips de filtro. Mis gastos usa un panel de filtros combinables con `Desde`, `Hasta`, búsqueda `Categoría` (incluye `Combustible`, `Peajes`, `Repuestos`, `Alimentación`, `Pasajes`, `Otros` y la descripción de Otros) y selector `Método de pago` (`Todos los métodos`, `Efectivo`, `Falta especificar`; sin Shell/Copec). Créditos filtra por `Todos`, `Pendiente` y `Pagado`.

### Tarjetas y secciones

- «Mis fletes» (`/fletes`) muestra la sección «Sin terminar» y «Fletes terminados» (`/fletes/terminados`) la sección «Terminados», cada pantalla con un máximo de 4 cards `article` por página usando PrimeReact `Paginator`, estado de página propio, reinicio al cambiar filtro (en pendientes) y ajuste a la última página válida; cada card usa PrimeReact `Accordion` controlado, contraída por defecto, y cada sección muestra un `Divider` de PrimeReact.
- Arriba de la lista, el grupo «Acciones de los fletes» muestra un único botón de dos fases, con estilo de texto sin borde ni fondo (`min-h-12`, `text-gray-600`, foco visible `focus-visible:ring-2`), icono `aria-hidden` y `aria-expanded` del estado: chevron a la derecha `pi-chevron-right` + «Desplegar todo» si alguna tarjeta visible de la página actual está contraída (`aria-expanded="false"`), o chevron hacia abajo `pi-chevron-down` + «Contraer todo» cuando todas las tarjetas visibles ya están desplegadas (`aria-expanded="true"`), incluso si se abrieron manualmente. Solo aparece cuando hay fletes filtrados y su acción masiva actúa sobre los fletes del filtro actual de la pantalla y todas sus páginas (en Fletes terminados, sobre todos los terminados). En listas vacías, filtradas a cero, cargando o con error no se muestra. El estado expandido es local de la pantalla, parte vacío (todas contraídas) y no se persiste.
- La fecha y la guía identifican la tarjeta como título `h2` (`text-base font-semibold text-gray-900`); debajo, el recorrido conserva su enlace al editor como subtítulo `h3` (`text-sm font-medium text-gray-600`). Los textos largos se ajustan al ancho y se conservan los marcadores de datos pendientes.
- Tarjeta de flete: `rounded-xl border border-gray-200 bg-white p-4`. Toda la tarjeta (fondo, encabezado y zonas no interactivas) alterna el detalle con clic o toque; los enlaces, botones, campos y el encabezado del `Accordion` ignoran ese clic para no duplicar el toggle ni interferir con su acción. El `article` conserva su semántica sin rol interactivo anidado y el foco visible y el teclado (Enter/Espacio, flechas, Home/End) viven en el encabezado nativo del `Accordion`.
- Tarjeta de sección del formulario (`TripFormSection`): `rounded-xl border border-gray-200 bg-white p-4 lg:p-6`, con encabezado `text-base font-semibold` e icono PrimeIcons opcional.
- Bloque anidado (carga, abono, gasto): `rounded-lg border border-gray-200 bg-gray-50 p-3` (`lg:p-2` en escritorio) con leyenda `text-xs font-medium text-gray-600`.
- Las acciones de agregar son `Button outlined` de PrimeReact (`min-h-12 w-full gap-2`, `lg:min-h-10` en escritorio) con icono `pi pi-plus-circle` y textos del mockup (`Agregar otra carga`, `Agregar otro gasto`, `Agregar otro abono` en móvil; `Agregar gasto`, `Agregar abono` en escritorio).
- Las acciones de eliminar son `Button text severity="danger"` con icono `pi pi-trash`.
- El resumen de combustible conserva los textos y el `<output>` etiquetado «Rendimiento» en un nivel secundario.

### Slider de pasos del editor de flete

- Nuevo y Editar flete comparten cuatro pasos en orden con etiquetas exactas: `Datos del flete`, `Combustible y odómetro`, `Gastos del flete` y `Abonos del flete`.
- El primitivo compartido `StepSlider` muestra un indicador `Paso N de 4` en una región `role="status"` con `aria-live="polite"`, controles anterior/siguiente (`Paso anterior`/`Paso siguiente`) de 48 px (`min-h-12 min-w-12`) y deshabilitados en los extremos, una pista horizontal con los pasos clicables (cada uno con número visible `aria-hidden`, etiqueta exacta como nombre accesible, `aria-current="step"` en el activo, `aria-controls` hacia su panel y roving tabindex `0`/`-1`) y una barra de progreso horizontal con transición. La pista oculta su barra de scroll (`step-slider-track`) y desplaza automáticamente el paso activo a la vista al avanzar o retroceder.
- El grupo de controles usa `role="group"` con `aria-label="Secciones del flete"`. Los botones de paso miden al menos 48 px de alto (`min-h-12`) y la pista se desplaza horizontalmente en móvil (`overflow-x-auto`); en escritorio los cuatro pasos quedan en una fila.
- El paso activo se resalta con `border-blue-600 bg-blue-600 font-semibold text-white` y su número con `bg-blue-700 text-white`; el inactivo conserva fondo blanco, borde gris y texto oscuro. El foco visible usa `focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2`, distinto de la selección.
- Se navega con clics, flechas izquierda/derecha (con vuelta circular), `Home` y `End`; los paneles se deslizan horizontalmente con `transition-transform` y cada panel inactivo permanece montado pero con `inert`, `aria-hidden="true"`, `invisible` y altura cero para que no sea alcanzable por teclado y no se pierdan inputs no controlados ni borradores.
- Cada panel activo es `role="region"` con `aria-labelledby` al botón de su paso. Si la validación falla, el editor cambia al paso del primer campo inválido (`Datos del flete` para valor del flete o peso, `Combustible y odómetro` para litros, método de pago, fecha o guía de carga, `Gastos del flete` para categoría o descripción de Otros, y `Abonos del flete` para categoría o descripción de Otros) y enfoca el control correspondiente; un bloqueo de término también mueve al paso responsable.
- Las acciones `Guardar avance`, `Terminar flete` y `Reabrir flete` viven fuera de los paneles: en la cabecera de escritorio y en el pie fijo móvil. Un flete terminado mantiene los cuatro pasos navegables con todos sus campos bloqueados. El volver del editor está disponible también en escritorio.
- El rótulo de avance de Datos del flete muestra `Completado` cuando las tres secciones de registros tienen contenido; mientras tanto el indicador global del slider sigue mostrando `Paso N de 4`.

### Filas condensadas de escritorio

- En escritorio, Gasto y Abono se dibujan como filas compactas `fieldset` con título `Gasto N · DD-MM-YYYY` / `Abono N · DD-MM-YYYY` (la fecha efectiva; si no hay, `Gasto N`/`Abono N`), campos `min-h-10`, selector de categoría compacto con placeholder deshabilitado `Selecciona una categoría`, campo condicional de descripción de Otros y botón de eliminar `lg:min-h-8`. Las cargas usan el mismo layout compacto con `Selecciona el método de pago` en su selector.
- El botón de eliminar conserva `aria-label` y el icono PrimeIcons; los textos de escritorio no muestran la etiqueta visible del botón.
- Cada tarjeta de sección muestra su total monetario en el encabezado con `formatMoney` y la suma de montos nulos como cero.

### Fechas de solo lectura

- En el editor del flete, la fecha de un gasto o abono es de solo lectura y muestra la fecha efectiva `DD-MM-YYYY`: la propia guardada o, si está vacía, la fecha del flete.
- La fecha propia guardada se conserva; la vacía sigue guardándose como `''` para que la fila siga acompañando al viaje si cambia su fecha.
- La edición de fecha propia de un gasto queda en el modal general de Mis gastos, donde el campo sí es editable.

### Créditos

- `CreditsScreen` (`/creditos`) es una sección `aria-label="Créditos"` con resumen en `<section aria-label="Resumen de créditos">` (`<dl>` con `Total general`, `Pendiente` y `Pagado`, montos con `formatMoney`), filtros por estado, búsqueda `Buscar por guía o flete`, lista de `article` paginada de a 4 con `Paginación de créditos` y estado vacío `No hay créditos que coincidan con el filtro.`.
- Cada tarjeta muestra estado, ruta, `Guía del flete`, fecha/hora `Pagado el` cuando corresponde, `Fecha de carga`, `Número de guía`, `Método de pago`, `Monto (CLP)`, enlace `Editar flete` y acción `Marcar pagado`/`Volver a pendiente`; una fecha o guía histórica faltante se muestra como `Falta completar`. Las acciones piden confirmación con títulos `¿Marcar este crédito como pagado?` y `¿Volver a pendiente?`.
- La pantalla incluye créditos de fletes activos, incluso terminados, y excluye efectivo y fletes en papelera. Es la única vista de listado que muestra cargas Shell/Copec; Mis gastos, saldos, resumen mensual, gráficos de gastos, tarjetas de flete y papelera las excluyen, mientras Utilidad las incluye en sus gastos reales.

### Sin conexión y sincronización

- `OfflineStatusBanner` es una región `role="status"` con `aria-live="polite"` sobre el contenido: ámbar `Sin conexión a internet` y rojo `Problemas con el servidor de la app`, más estados azules de cambios pendientes o sincronización. Ofrece `Reintentar` y `Sincronizar ahora` según el caso, y el conteo `N cambio(s) pendiente(s) de sincronizar`.
- `OfflineConflictDialog` muestra un conflicto con contador, operación, `Tu cambio local`, `Estado en el servidor`, diferencias y acciones `Reintentar`, `Descartar local` y `Recargar servidor` (además de `Decidir después`); mientras haya conflictos, la cola queda en pausa y el aviso permanece accesible desde la barra.
- `LogoutPendingDialog` (`¿Cerrar sesión?`) bloquea el cierre con cambios pendientes y ofrece `Cancelar` y `Sincronizar ahora`; nunca descarta la cola local.

### Utilidad · Resumen del mes y gráfico de torta

- `UtilityScreen` prioriza «Resumen del mes» al inicio, con selector de mes integrado, cinco totales y el detalle por flete debajo. Se conservan las fórmulas y los casos pendientes y sin fecha. Utilidad es la única vista que suma las cargas a crédito Shell/Copec en los gastos reales; el resto de resúmenes, saldos y movimientos las excluye.
- `UtilityPieChart` reparte el valor de fletes entre rampla, comisión, gastos reales y utilidad; el bruto no es otra porción. Paleta de categorías nativa de Tailwind: azul (`blue-600`), ámbar (`amber-500`), violeta (`violet-600`) y verde (`emerald-600`), con etiquetas y montos legibles sin depender del color.
- SVG propio, sin dependencias nuevas. Pasar el mouse, enfocar o tocar una porción o su leyenda actualiza el monto y porcentaje; la leyenda ofrece botones de 48 px y acceso con teclado. La distribución completa tiene descripción para lectores de pantalla. Las porciones no dibujan recuadro de foco exterior (`outline-none`): el foco por teclado sigue visible en la porción activa con su borde oscuro (`stroke-gray-900`).
- Cada porción muestra su porcentaje con `formatDecimal` en una capa superpuesta `aria-hidden` con `pointer-events: none`: texto de peso normal (`font-weight 400`), sin halo ni contorno, de 11 unidades SVG. La porción seleccionada siempre usa porcentaje blanco (`fill-white`) y un tono activo al 100%: `blue-600` y `violet-600` se mantienen; comisión y utilidad se oscurecen a `amber-700` y `emerald-700` para conservar contraste >= 4.5. Las porciones inactivas mantienen su tono base al 80% sobre la tarjeta blanca y porcentaje oscuro (`fill-gray-900`, salvo violeta inactiva con `fill-gray-950`); las etiquetas externas siempre son `fill-gray-900` sobre blanco. Las porciones de al menos 8% lo llevan dentro a radio medio (58 sobre 88); las más angostas lo llevan afuera con una línea guía (`stroke-gray-700`) anclada dentro de la porción, separadas verticalmente por lado y dentro de un viewBox con margen (`250 × 210`) que evita recortes en 390 y 320 sin encoger la torta.
- Se omiten las porciones cero; una sola porción se dibuja como círculo y muestra una única etiqueta `100%` centrada. Mes vacío, datos inválidos y pérdida no dibujan torta ni etiquetas; la pérdida muestra el valor firmado y la explicación. Las líneas guía y etiquetas no alteran los manejadores de hover, teclado ni toque de las porciones.

### Tarjeta de resumen mensual

- `MonthlySummaryCard` es un `<aside aria-label="Resumen mensual">` con `rounded-md border border-gray-200 bg-white p-4 lg:p-6`.
- Muestra el total gastado del mes calendario actual (`text-3xl font-bold tracking-tight tabular-nums lg:text-4xl`), los abonos recibidos en `text-blue-700`, y las filas de combustible (litros y monto) y peajes/otros gastos con montos `font-mono`.
- Los valores salen de `monthlySummaryOf`, que excluye las cargas a crédito Shell/Copec; la tarjeta solo formatea con es-CL y los rótulos aprobados.

### Lista unificada «Movimientos registrados»

- `MovementList` es un contenedor `rounded-md border border-gray-200 bg-white` con `<ul className="divide-y divide-gray-100">`; cada `MovementRow` es un `<li>` con un único control activo: enlace al flete para una carga de combustible y botón para editar un gasto. Muestra 6 movimientos por página en escritorio (4 en móvil) con PrimeReact `Paginator` (etiquetas es-CL, 48 px) cuando hay más de una página; las filas adicionales aprovechan el alto libre de la columna sin superar el resumen y sin generar scroll extra. El total y el resumen siguen usando todos los movimientos filtrados, el filtro vuelve a la página 1, borrar la última fila ajusta a la página válida y cambiar de página vuelve arriba.
- La fila (`min-h-16`, `hover:bg-gray-50`) muestra icono PrimeIcons por categoría (`pi-bolt` combustible, `pi-ticket` peajes, `pi-wrench` repuestos, `pi-shopping-bag` alimentación, `pi-car` pasajes, `pi-receipt` otros), título (la categoría o la descripción en Otros, con `Sin descripción` en históricos vacíos), metadato con fecha (`DD-MM` móvil, `DD-MM-YYYY` escritorio), ruta, litros y método de pago cuando corresponde, `Por revisar`, y el monto o `Por completar`. Las cargas de crédito Shell/Copec se excluyen de esta lista. `Por revisar` es un check manual por gasto (`needsReview`); fuera de los formularios solo se muestra como esta marca ámbar en movimientos, sin alterar totales, filtros, orden, validación ni bloqueos, y queda deshabilitado en fletes terminados o gastos protegidos.
- Los colores de revisión usan `text-amber-700` nativo; el resto, `text-blue-600`/`text-gray-500`/`text-gray-900`.

### Modal «Anotar gasto en flete» y ConfirmDialog

- `ExpenseDialog` es un `Dialog` modal de PrimeReact con `dismissableMask`, `closeOnEscape`, `closable`, `draggable={false}`, `resizable={false}` y `className="w-11/12 max-w-lg"`. Se usa para alta y edición; incluye selector `Flete` obligatorio, fecha, categoría estática (`Selecciona una categoría` deshabilitado y preseleccionado, `Peajes`, `Repuestos`, `Alimentación`, `Pasajes`, `Otros`), monto y `Por revisar`, y acciones `Cancelar`/`Guardar gasto`/`Guardar cambios` y `Eliminar gasto` al editar, con `min-h-12`. Un borrador vacío sin categoría se descarta sin guardar; con contenido exige categoría y, al elegir `Otros`, muestra `Descripción del gasto Otros` (obligatoria, 1 a 120 caracteres y ayuda `De 1 a 120 caracteres.`). El `concept` legado de otras categorías se conserva sin editarse.
- `ConfirmDialog` es un `Dialog` modal de PrimeReact con `dismissableMask`, `closeOnEscape`, `closable`, `showCloseIcon={false}`, `draggable={false}` y `resizable={false}`. El pie usa `Button` secundario outlined para «Cancelar» y `Button severity="danger"` para confirmar; ambos `min-h-12`.
- El título de confirmación de un gasto en Mis gastos usa la etiqueta visible de su categoría (`¿Eliminar gasto «Categoría»?`); en el editor de un flete usa la posición visible del grupo (`¿Eliminar Gasto N?`, `¿Eliminar Abono N?`, `¿Eliminar Carga N?`). Los créditos confirman con `¿Marcar este crédito como pagado?` o `¿Volver a pendiente?`.

## Accesibilidad

- Landmarks y nombres: `nav` «Navegación principal», encabezados `h1` por pantalla, listas etiquetadas y `fieldset`/`legend` por fila.
- Los enlaces de abrir flete conservan el nombre accesible `Abrir flete <recorrido>`; los accesos de Inicio usan `aria-labelledby`/`aria-describedby`.
- En «Mis fletes» el encabezado nativo del `Accordion` («Detalles del flete») conserva el foco visible y responde a Enter y Espacio; las tarjetas parten contraídas, el clic en zonas no interactivas alterna su detalle y los controles internos (enlaces, «Eliminar») mantienen su acción independiente.
- `ConfirmDialog` cubre Cancelar, Escape y clic en el fondo sin borrar; solo la confirmación explícita elimina. Los filtros de estado de Créditos usan `aria-pressed`; la barra de conexión es `role="status"` con `aria-live="polite"` y los diálogos de conflicto y cierre de sesión conservan foco, Escape y acciones de 48 px en móvil.
- El saldo negativo conserva el signo antes de `$` y el color `text-red-600`; los positivos y el cero son neutros.
- Se respeta `prefers-reduced-motion` con la regla base de `index.css`.
- El slider de pasos del editor expone el indicador `role="status"`, grupo de pasos con `aria-label`, asociación con `aria-controls`/`aria-labelledby`, `aria-current="step"`, roving tabindex y navegación por flechas, `Home` y `End`; los paneles inactivos quedan `inert` y `aria-hidden`.
- En móvil los controles táctiles mantienen un objetivo mínimo de 48 px (`min-h-12`), incluidos los enlaces de volver, controles de paso, chips y botones fijos; las pruebas E2E lo verifican.

## Historia

La migración anterior a tokens MD3 personalizados, rail lateral y barra inferior fue reemplazada por esta base nativa de Tailwind CSS y PrimeReact. La paridad con los diseños Penpot/Stitch se completó en las fases T1–T6 de `odd/tasks/penpot-parity.md`, y T7 actualizó esta documentación y cerró los avisos de revisión. Los artboards históricos de `design/trucker-notebook/` quedan como referencia de las historias funcionales; la referencia visual vigente son los tableros de Penpot de Stitch adaptados a esta paleta. Las historias posteriores incorporaron la pantalla Créditos, la categoría Pasajes, la descripción obligatoria de Otros, la fecha/guía de cargas, los defaults de categoría/método con placeholders deshabilitados, las categorías y descripción de Otros en abonos, el formato CLP en vivo del valor del flete, el agrupado de miles en odómetros, la alineación del método de pago en la fila de carga, el botón «Ver fletes terminados» alineado a la izquierda, el «Volver atrás» de Fletes terminados en escritorio y los componentes de conexión y sincronización descritos aquí. `design/system.html` se rehízo con esta misma base nativa de Tailwind y PrimeReact, y la página Penpot `T15 · Editor de fletes — 4 pasos` se regeneró con el `StepSlider` y las categorías/campos vigentes.
