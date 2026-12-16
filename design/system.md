# Sistema de diseño · Mi cuaderno de ruta

La interfaz usa React 19, Tailwind CSS v4 y **PrimeReact 10** con el tema **Lara Light Blue** y **PrimeIcons**. No hay tokens MD3, variables de color propias ni `@theme`: las pantallas usan únicamente valores nativos de Tailwind y componentes/estilos nativos de PrimeReact. `Frontend/src/index.css` solo carga Tailwind, el tema de PrimeReact, PrimeIcons, Roboto (self-hosted) y reglas base mínimas de accesibilidad.

La referencia visual son los tableros de Penpot derivados de los diseños de Stitch: fondo gris claro, tarjetas blancas con borde, azul primario, tipografía Roboto, y barra superior horizontal en escritorio con encabezados locales por pantalla en móvil.

## Color · clases nativas de Tailwind

| Rol | Clases | Uso |
| --- | --- | --- |
| Fondo de la app | `bg-gray-50` | Fondo general |
| Superficie | `bg-white` | Tarjetas, encabezados y campos |
| Texto principal | `text-gray-900` | Títulos, valores, etiquetas |
| Texto secundario | `text-gray-600` | Ayudas, descripciones |
| Texto de apoyo | `text-gray-500` | Metadatos, contadores, rótulos pequeños |
| Borde de tarjeta | `border-gray-200` | Tarjetas y divisores |
| Borde de campo | `border-gray-300` | Inputs nativos y `<select>` |
| Primario | `bg-blue-600`, `hover:bg-blue-700`, `text-white` | Tarjeta principal de Inicio, pestañas activas y acentos |
| Primario suave | `bg-blue-50`, `text-blue-700` | Enlace activo de la barra superior |
| Sobre primario | `text-blue-100` | Texto de ayuda sobre `bg-blue-600` |
| Foco de campo nativo | `focus:border-blue-600`, `focus:ring-2`, `focus:ring-blue-100` | `<select>` nativo |
| Peligro | `severity="danger"` de PrimeReact; `text-red-600` | Botones de eliminar y saldo negativo |
| Fondo de bloque anidado | `bg-gray-50` | `Carga`, `Abono` y `Gasto` dentro de una tarjeta |
| Estado vacío | `border-dashed border-gray-300 bg-white` | Listas vacías |

Los botones usan el estilo nativo de PrimeReact: primario por defecto, `outlined` para acciones de agregar, `text` para enlaces de acción y `severity="danger"` para eliminar. No se sobreescriben colores con variables crudas ni clases arbitrarias.

## Tipografía

Roboto se sirve localmente en pesos 400, 500 y 700. Se usan las utilidades tipográficas nativas de Tailwind:

| Uso | Clases |
| --- | --- |
| Título de página en escritorio | `text-3xl font-semibold text-gray-900` |
| Título de página en móvil | `text-xl font-semibold text-gray-900` |
| Título de tarjeta o sección | `text-base font-semibold text-gray-900` |
| Título de acción | `text-xl font-semibold` o `text-base font-semibold` |
| Texto de párrafo o ayuda | `text-sm text-gray-600` |
| Etiqueta de campo | `text-sm font-medium text-gray-900` |
| Metadato o leyenda | `text-xs font-medium text-gray-500` |
| Monto o valor destacado | `text-lg font-semibold` o `text-base font-semibold` |

## Geometría, espaciado y objetivos táctiles

Se usa la escala por defecto de Tailwind, sin valores arbitrarios:

- **Contenedor de escritorio**: `mx-auto max-w-6xl` con `px-6` y `py-8`.
- **Barra superior**: `h-16` (64 px), borde inferior `border-gray-200`, fondo `bg-white`.
- **Radios**: `rounded-md` (6 px) en controles, `rounded-lg` (8 px) en bloques anidados, `rounded-xl` (12 px) en tarjetas.
- **Controles**: `h-12` (48 px) en campos y botones de acción; `h-14` en el envío principal del formulario.
- **Área táctil**: `min-h-12` (48 px) mínimo en botones y enlaces de acción en móvil.
- **Separación**: `gap-3`/`gap-4` en móvil y `gap-6` en escritorio; `p-4` en tarjetas móviles y `p-6` en escritorio.
- **Grillas**: tarjetas de Mis fletes en `lg:grid-cols-2`; formulario de flete en `lg:grid-cols-2` con dos columnas y colocación explícita; campos internos en `sm:grid-cols-2`.

## Layout responsive

### Escritorio (`lg`, 1024 px y más)

- `TopBar` visible: marca «Mi cuaderno de ruta», `<nav aria-label="Navegación principal">` con los cuatro destinos (`Inicio`, `Nuevo flete`, `Mis fletes`, `Gastos`) y una ayuda breve a la derecha.
- El destino activo usa `NavLink` con `aria-current="page"` y se pinta con `bg-blue-50 text-blue-700`.
- No hay rail lateral ni barra inferior fija.
- `Main` centra el contenido con ancho máximo nativo y padding horizontal/vertical de escritorio.
- Las pantallas muestran su título de escritorio dentro del contenido; los encabezados móviles quedan ocultos con `lg:hidden`.

### Móvil (menos de `lg`)

- No hay navegación global fija; cada pantalla muestra su encabezado blanco con borde inferior.
- Mis fletes y Gastos incluyen enlace de volver a Inicio, título y, si corresponde, cantidad de registros; Mis fletes y Nuevo flete muestran pestañas locales cuando aplican.
- El contenido de cada pantalla usa `px-4` y `py-4`/`py-6`; el formulario del flete apila las tarjetas Datos → Combustible → Abonos → Gastos.

## Componentes

### Campos y formularios

- `InputText` y `InputTextarea` de PrimeReact con `className="h-12 w-full min-w-0"` (el textarea usa `field-sizing-content min-h-16 w-full`).
- Controles nativos cuando corresponde: `<input type="date">`, `<input type="time">`, `<textarea>` y `<select>` en `ExpenseRow` con clases estándar de Tailwind.
- Cada campo conserva `<label htmlFor>`; los grupos dinámicos usan `<fieldset>` y `<legend>` con nombres `Carga N`, `Abono N` y `Gasto N`.
- `Trips` y otros registros conservan `<ul>`/`<li>` y los encabezados de tramo `Fecha por completar`.

### Tarjetas y secciones

- Tarjeta principal: `rounded-xl border border-gray-200 bg-white p-4` (`lg:p-6` en escritorio).
- Bloque anidado (carga, abono, gasto): `rounded-lg border border-gray-200 bg-gray-50 p-4` con leyenda `px-1 text-sm font-medium text-gray-600`.
- Las acciones de agregar son `Button outlined` de PrimeReact a ancho completo (`min-h-12 w-full gap-2`) con icono `pi pi-plus-circle`.
- Las acciones de eliminar son `Button text severity="danger"` con icono `pi pi-trash`.
- El resumen de combustible conserva los textos y el `<output>` etiquetado «Rendimiento».

### Diálogo de confirmación

`ConfirmDialog` es un `Dialog` modal de PrimeReact con `dismissableMask`, `closeOnEscape`, `closable`, `showCloseIcon={false}`, `draggable={false}` y `resizable={false}`. El pie usa `Button` secundario outlined para «Cancelar» y `Button severity="danger"` para confirmar; ambos `min-h-12`. El título y la descripción llegan por props.

### Navegación y enlaces

- `Link`/`NavLink` reales para todas las rutas; los enlaces con apariencia de botón usan las clases nativas `p-button p-component` y, cuando corresponde, `p-button-outlined`.
- La tarjeta principal de Inicio usa `rounded-xl bg-blue-600 p-4 text-white hover:bg-blue-700` con iconos `pi`.
- El enlace «Saltar al contenido» es el primer foco, oculto visualmente con `sr-only` y visible con `focus:not-sr-only` en la esquina superior izquierda.

## Accesibilidad

- Landmarks y nombres: `nav` «Navegación principal», encabezados `h1` por pantalla, listas etiquetadas y `fieldset`/`legend` por fila.
- Los enlaces de abrir flete conservan el nombre accesible `Abrir flete <recorrido>`; los enlaces de Inicio usan `aria-labelledby`/`aria-describedby`.
- El saldo negativo conserva el signo antes de `$` y el color `text-red-600`; los positivos y el cero son neutros.
- Se respeta `prefers-reduced-motion` con la regla base de `index.css`.
- Los botones y acciones de móvil mantienen un objetivo táctil mínimo de 48 px (`min-h-12`).

## Historia

La migración anterior a tokens MD3 personalizados, rail lateral y barra inferior fue reemplazada por esta base nativa de Tailwind CSS y PrimeReact en las fases T1–T6 de `odd/tasks/penpot-ui-redesign.md`. Los artboards históricos de `design/trucker-notebook/` quedan como referencia de las historias funcionales; la referencia visual vigente son los tableros de Penpot de Stitch adaptados a esta paleta.
