# Sistema de diseño · Mi cuaderno de ruta

> **Nota de vigencia (10/12/2026).** La app migró a **shadcn/ui** (estilo new-york, base `neutral`).
> La paleta de este documento quedó **histórica**: los valores de color salen ahora de la paleta de
> shadcn en `Frontend/src/index.css`, y los roles MD3 sobreviven como nombres que apuntan a ella.
> Siguen vigentes la tipografía, la geometría, la escala de espaciado, la elevación y las reglas de
> uso de cada rol; lo que ya no vale es que estos valores sean la fuente de verdad del color.
> Los elementos que se conservan por ser nativos de móvil —`<fieldset>`, `<ul>`, `<nav>`,
> `<label htmlFor>`— siguen escribiendo `bg-surface`, `border-outline-variant` y compañía.

Tokens de Material Design 3 para la app de fletes. **No** son una extracción de tokens
existentes: son roles MD3 generados desde la semilla de marca `#2f6f5e` (verde de la
identidad) con el algoritmo oficial, y reemplazan la paleta ad-hoc que usaban los
artboards 04/05.

**Procedencia.** Valores generados con el algoritmo de MD3
(`@material/material-color-utilities@0.3.0`) desde la semilla `#2f6f5e`: no son valores
elegidos a ojo. El contrato de tonos de `surface` es **99** (verificado en `scheme.ts` de
la librería oficial; `surface` no cambia de valor). Los nombres heredan el contrato de
roles de `design/trucker-notebook/05-desktop-trip-workspace.html` (`:root`), que fue el
design source histórico. El antiguo `Frontend/gestiona-tu-ruta/app/globals.css` era el
único otro design source del proyecto y fue eliminado en el reinicio; no aportaba más que
el theme por defecto de Tailwind.

**Tipografía.** MD3 especifica Roboto. La regla de artboards prohíbe referenciar fuentes
externas, así que Roboto se embebe como woff2 en base64 (subset latin, pesos 400/500/700)
dentro del `<style>` de cada artboard y del `@theme` de `Frontend/src/index.css`: cero
requests de red y la tipografía real garantizada. El fallback `system-ui` solo actúa si el
navegador no puede usar la fuente embebida.

## Color · roles primarios

| Token | Valor | Uso |
| --- | --- | --- |
| `--md-primary` | `#326859` | Acciones principales, nav activa, foco, `Guardar` |
| `--md-on-primary` | `#ffffff` | Texto e iconos sobre primary |
| `--md-primary-container` | `#b5eedb` | Contenedores suaves, indicador activo, chips |
| `--md-on-primary-container` | `#002019` | Texto sobre primary-container |
| `--md-secondary` | `#4b635b` | Acciones de apoyo, texto secundario fuerte |
| `--md-on-secondary` | `#ffffff` | Texto sobre secondary |
| `--md-secondary-container` | `#cde9de` | Fondo de acciones tonales |
| `--md-on-secondary-container` | `#072019` | Texto sobre secondary-container |
| `--md-tertiary` | `#416277` | Rol informativo: avisos de proceso (depósito, recuperación). Acento cuando no hay estado de dominio |
| `--md-on-tertiary` | `#ffffff` | Texto sobre tertiary |
| `--md-tertiary-container` | `#c5e7ff` | Aviso informativo (depósito, recuperación) |
| `--md-on-tertiary-container` | `#001e2d` | Texto sobre tertiary-container |
| `--md-error` | `#ba1a1a` | Eliminar, errores de campo |
| `--md-on-error` | `#ffffff` | Texto sobre error |
| `--md-error-container` | `#ffdad6` | Fondo de error |
| `--md-on-error-container` | `#410002` | Texto sobre error-container |

## Color · superficies

| Token | Valor | Uso |
| --- | --- | --- |
| `--md-surface` | `#fbfdfa` | Fondo base de la app |
| `--md-on-surface` | `#191c1b` | Texto principal |
| `--md-surface-dim` | `#d8dbd8` | Escenario detrás del contenedor |
| `--md-surface-container-lowest` | `#ffffff` | Tarjetas elevadas, campos |
| `--md-surface-container-low` | `#f2f4f1` | Filas alternas |
| `--md-surface-container` | `#eceeeb` | Secciones y hojas |
| `--md-surface-container-high` | `#e6e9e6` | Diálogo, nav bar, app bar |
| `--md-surface-container-highest` | `#e1e3e0` | Card filled, chips |
| `--md-on-surface-variant` | `#3f4945` | Texto secundario, labels, help |
| `--md-surface-variant` | `#dbe5df` | Relleno de campos, divisores fuertes |
| `--md-outline` | `#6f7975` | Bordes de campos y contornos |
| `--md-outline-variant` | `#bfc9c4` | Divisores, bordes de card outlined |
| `--md-inverse-surface` | `#2e312f` | Snackbar |
| `--md-inverse-on-surface` | `#eff1ee` | Texto del snackbar |
| `--md-inverse-primary` | `#9ad2bf` | Acento sobre snackbar |
| `--md-scrim` | `#000000` | Backdrop de diálogo al 32% |

## Color · rol semántico

MD3 no define `success`, `warning` ni `info`: se agrega **solo** `warning`, generado con
`TonalPalette.fromHueAndChroma(75, 60)` y el contrato estándar de tonos (rol 40, `on` 100,
contenedor 90, `on` contenedor 10). Los otros estados se mapean, no se inventan: los
positivos usan `primary`, los informativos `tertiary` (hue 237, que lee informativo) y
`error` ya existía. Hues bien separados: primary 176, warning 74, error 25, tertiary 237.

| Token | Valor | Uso |
| --- | --- | --- |
| `--md-warning` | `#825500` | Texto e iconos de aviso sobre superficie |
| `--md-on-warning` | `#ffffff` | Texto sobre warning |
| `--md-warning-container` | `#ffddb2` | Badge «Por completar», dato faltante |
| `--md-on-warning-container` | `#291800` | Texto sobre warning-container |

### Estado → rol

| Estado de dominio | Rol |
| --- | --- |
| Flete terminado, acción positiva | `--md-primary-container` / `--md-on-primary-container` |
| Por completar, dato faltante | `--md-warning-container` / `--md-on-warning-container` |
| Error, dato inválido, acción destructiva | `--md-error-container` / `--md-on-error-container` |
| Aviso informativo (depósito, recuperación) | `--md-tertiary-container` / `--md-on-tertiary-container` |
| Neutro (chip, fila alterna) | `--md-surface-container-highest` / `--md-on-surface-variant` |

## Tipografía

Escala MD3 con stack de sistema. Pesos: regular 400, medium 500, bold 700.

| Token | Valor | Uso |
| --- | --- | --- |
| `--md-font-family` | `Roboto, system-ui, -apple-system, "Segoe UI", sans-serif` | Toda la interfaz |
| `--md-typescale-display-small` | `36px/44px 400` | Cifras de saldo destacadas |
| `--md-typescale-headline-large` | `32px/40px 400` | Título de pantalla en escritorio |
| `--md-typescale-headline-medium` | `28px/36px 400` | `h1` de pantalla |
| `--md-typescale-headline-small` | `24px/32px 400` | `h1` en móvil |
| `--md-typescale-title-large` | `22px/28px 400` | Título de diálogo |
| `--md-typescale-title-medium` | `16px/24px 500` | `h2` de sección, fila de flete |
| `--md-typescale-title-small` | `14px/20px 500` | `h3`, fecha de grupo |
| `--md-typescale-body-large` | `16px/24px 400` | Texto de párrafo, valor de campo |
| `--md-typescale-body-medium` | `14px/20px 400` | Ayuda, secundario |
| `--md-typescale-body-small` | `12px/16px 400` | Notas al pie |
| `--md-typescale-label-large` | `14px/20px 500` | Texto de botones y nav |
| `--md-typescale-label-medium` | `12px/16px 500` | Badges y chips |
| `--md-typescale-label-small` | `11px/16px 500` | Etiqueta de nav bar |

## Forma

| Token | Valor | Uso |
| --- | --- | --- |
| `--md-shape-none` | `0` | Divisores a sangre |
| `--md-shape-xs` | `4px` | Campo outlined, snackbar, badge |
| `--md-shape-sm` | `8px` | Chip, botón tonal, fila de gasto |
| `--md-shape-md` | `12px` | Card, panel de sección |
| `--md-shape-lg` | `16px` | FAB, card extendida, hoja |
| `--md-shape-xl` | `28px` | Diálogo, bottom sheet |
| `--md-shape-full` | `9999px` | Botón filled/outlined/text, indicador de nav, chip de filtro |

## Elevación

Niveles MD3. El reposo usa sombra; no se usa overlays tonales porque el tema es claro y
de bajo contraste, donde el overlay ensuciaría las superficies.

| Token | Valor | Uso |
| --- | --- | --- |
| `--md-elevation-0` | `none` | Superficie plana |
| `--md-elevation-1` | `0 1px 2px rgb(0 0 0/.30), 0 1px 3px 1px rgb(0 0 0/.15)` | Card elevated, app bar al scrollear |
| `--md-elevation-2` | `0 1px 2px rgb(0 0 0/.30), 0 2px 6px 2px rgb(0 0 0/.15)` | FAB en reposo |
| `--md-elevation-3` | `0 1px 3px rgb(0 0 0/.30), 0 4px 8px 3px rgb(0 0 0/.15)` | FAB elevado, nav bar fija |
| `--md-elevation-4` | `0 2px 3px rgb(0 0 0/.30), 0 6px 10px 4px rgb(0 0 0/.15)` | Side sheet |
| `--md-elevation-5` | `0 4px 4px rgb(0 0 0/.30), 0 8px 12px 6px rgb(0 0 0/.15)` | Diálogo modal |

## Espaciado

Grilla de 4. Se usa el valor, no un token semántico: MD3 no define escala de espaciado.

| Token | Valor | Uso |
| --- | --- | --- |
| `--md-space-1` | `4px` | Separación mínima dentro de un control |
| `--md-space-2` | `8px` | Gap entre label y campo, icono y texto |
| `--md-space-3` | `12px` | Gap de grilla de campos en móvil |
| `--md-space-4` | `16px` | Padding de card y de pantalla en móvil |
| `--md-space-6` | `24px` | Padding de pantalla en escritorio, gap de bloque |
| `--md-space-8` | `32px` | Separación entre secciones mayores |
| `--md-space-12` | `48px` | Margen superior de pantalla en escritorio |

## Componentes

### Botones
- **Filled** `--md-primary` sobre `--md-on-primary`, 40px de alto, radio `--md-shape-full`, padding `0 24px`, `--md-typescale-label-large`.
- **Tonal** `--md-secondary-container` sobre `--md-on-secondary-container`. Es el botón de acción opcional, no destructiva.
- **Outlined** transparente, borde 1px `--md-outline`, texto `--md-primary`. Para acciones secundarias junto a un filled.
- **Text** sin fondo ni borde, texto `--md-primary`. Para «Volver» y acciones terciarias.
- **Elevated** como filled pero con `--md-elevation-1`. No se usa en esta app.
- **Extended FAB** `--md-primary`, alto 56px, radio `--md-shape-lg`, icono + label. **No se usa en
  esta app**: «Nuevo flete» ya es un destino de la navegación, y duplicarlo en un FAB daría dos acciones
  idénticas en la misma pantalla. Queda definido por completitud del sistema.
- Área táctil mínima **48×48**, aunque el alto visual sea 40.
- Estado `:active`/`:hover`: superficie al 8% de `--md-on-primary` encima. Sin cambio de color de marca.

### Campos de texto
- **Outlined**, alto 56px, radio `--md-shape-xs`, borde 1px `--md-outline`, fondo `--md-surface-container-lowest`.
- Label flotante que se achica a `--md-typescale-body-small` al enfocar o tener valor.
- Al enfocar: borde 2px `--md-primary`.
- Error: borde 2px `--md-error`, supporting text en `--md-error`.
- Supporting text bajo el campo en `--md-typescale-body-small` y `--md-on-surface-variant`.
- `textarea` crece verticalmente, mínimo 96px.

### Cards
- **Elevated**: fondo `--md-surface-container-lowest`, radio `--md-shape-md`, `--md-elevation-1`. Es la tarjeta de flete.
- **Filled**: fondo `--md-surface-container-highest`, sin sombra. Es la tarjeta de saldo/dinero.
- **Outlined**: borde 1px `--md-outline-variant`, sin sombra. Es el bloque de sección del editor.

### Navegación
- **Navigation bar** (móvil): alto 80px, fondo `--md-surface-container-high`, `--md-elevation-3`, 3 destinos.
  Destino activo: indicador pill de 64×32 con radio `--md-shape-full` en `--md-primary-container`,
  icono en `--md-on-primary-container` y label en `--md-on-surface`. Inactivo en `--md-on-surface-variant`.
  Label a `--md-typescale-label-medium`.
- **Navigation rail** (escritorio, ≥1024px): ancho 88px, fondo `--md-surface-container`,
  indicador pill de 56×32, label debajo del icono. Reemplaza la nav bar.
- **Top app bar** (escritorio): alto 64px, fondo `--md-surface`, título `--md-typescale-title-large`.
- No se usan drawer ni tabs: la app tiene tres destinos fijos.

### Diálogo
- Fondo `--md-surface-container-high`, radio `--md-shape-xl`, padding 24px, ancho máximo 360px,
  `--md-elevation-5`, backdrop `--md-scrim` al 32%.
- Título `--md-typescale-title-large`, cuerpo `--md-typescale-body-medium`.
- Acciones alineadas a la derecha, texto: «Cancelar» (text) y la acción (filled o error filled).
- Foco inicial en «Cancelar».

### Snackbar
- Fondo `--md-inverse-surface`, texto `--md-inverse-on-surface`, radio `--md-shape-xs`,
  `--md-elevation-3`, ancho máximo 480px, aparece sobre la nav bar.
- Es el único canal para «no se guarda información» y para confirmar añadir/eliminar filas.

### Lista y filas
- Fila de flete: alto mínimo 72px, padding `16px`, `--md-typescale-body-medium` para el detalle
  y `--md-typescale-title-medium` para la ruta. Leading: fecha o guía. Trailing: chevron o badge.
- Badge de avance: radio `--md-shape-xs`, `--md-typescale-label-medium`. «Por completar» en
  `--md-warning-container` sobre `--md-on-warning-container`, «Terminado» en
  `--md-primary-container` sobre `--md-on-primary-container`.

### Chips
- **Assist** para enlaces de vuelta; **filter** para el estado del flete. Alto 32px,
  radio `--md-shape-sm`, borde 1px `--md-outline`, label `--md-typescale-label-large`.

## Reglas de la app que el sistema no cubre

- **Foco visible**: anillo de 3px en `--md-primary` con `outline-offset: 2px`, para que el hueco
  muestre la superficie y el anillo se separe incluso sobre un botón filled. El ámbar `#98621b`
  que usaba 04/05 se descarta: sobre rellenos verdes daba 1.28:1.
- **Contraste**: todo texto sobre su superficie ≥ 4.5:1; `--md-outline` es no-textual y solo
  necesita 3:1.
- **Movimiento**: transiciones de 150ms `cubic-bezier(.2,0,0,1)`; ninguna bajo
  `prefers-reduced-motion: reduce`.
- **Área táctil**: 48px mínimo en cualquier control, incluidos chips y botones de icono.

### Por qué el rol primario usa chroma 28 y no el que emite el generador

`themeFromSourceColor(#2f6f5e)` **no respeta el chroma de su propia semilla**. La semilla tiene
chroma 31.1, pero el generador emite `primary` con chroma 37.3 y `primary-container` con **48.0**,
porque el tono 90 de un verde admite mucha más saturación dentro del gamut y la librería lo
aprovecha. El resultado se lee como un menta fluorescente al lado del resto del sistema:
`secondary` está en chroma 15.8 y `tertiary` en 24.2, o sea que el rol primario quedaba al triple
de ellos.

La corrección es fijar el chroma explícitamente con `TonalPalette.fromHueAndChroma(175.9, 28)` y
regenerar los cuatro roles del primario. La escala queda coherente y jerárquica: primario 28 ›
terciario 24 › secundario 16 › contorno 8 › superficie 4. El primario sigue siendo el rol más
cromático, que es su trabajo, pero por hue y no por gritar.

El contraste no se degrada: `on-primary`/`primary` 6.44:1 y `on-primary-container`/
`primary-container` 13.29:1. Cualquier chroma entre 10 y 28 cumple 4.5:1, así que la decisión es
estética y no de accesibilidad.
