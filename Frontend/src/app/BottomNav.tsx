import { NavLink } from 'react-router'
import { destinations } from './navigation'

/**
 * Barra de navegación inferior del armazón (`.nav-bar` del artboard aprobado
 * `design/trucker-notebook/06-material-mobile.html`): los cuatro destinos de la aplicación.
 *
 * Se muestra solo por debajo de `lg`; desde `lg` el armazón usa el rail lateral (`NavRail`) con
 * los mismos destinos. Los destinos viven en `navigation.ts` para que ambos armazones compartan
 * rutas, rótulos e iconos.
 *
 * Es `NavLink` y no `Link` más estado local: el destino activo lo decide la URL, así que abrir
 * una URL pegada o volver con el botón «atrás» deja el destino correcto marcado sin código
 * extra. `end` reproduce la comparación exacta del artboard (`href === target`); sin él, `/fletes`
 * seguiría activo en `/fletes/nuevo` y se verían dos destinos a la vez.
 *
 * Cada destino conserva un `NavLink` real y recibe la apariencia de botón de PrimeReact con la
 * clase documentada `p-button`, sin cambiar la semántica de enlace. `NavLink` establece
 * `aria-current="page"` en el destino activo y el estilo lo usa directamente.
 */

/**
 * Un destino: icono arriba y rótulo debajo, centrados como en el artboard, y el fondo tonal como
 * única marca del destino activo. `min-h-12` garantiza un objetivo táctil mínimo de 48 px.
 */
const linkClass =
  'p-button p-component p-button-text min-h-12 w-full flex-col gap-1 px-1 py-2 text-xs text-on-surface-variant aria-[current=page]:bg-primary-container aria-[current=page]:text-on-primary-container'

export function BottomNav() {
  return (
    <nav
      aria-label="Navegación principal"
      className="fixed inset-x-0 bottom-0 z-30 mx-auto grid w-full max-w-sm grid-cols-4 gap-md-1 bg-surface-container px-md-2 pt-md-3 shadow-elevation-3 md:max-w-xl lg:hidden"
      // El área segura del teléfono no tiene token: se suma aquí al relleno inferior del
      // artboard (md-3). Su reserva en el contenido vive en `RootLayout`.
      style={{ paddingBottom: 'calc(var(--md-space-3) + env(safe-area-inset-bottom, 0px))' }}
    >
      {destinations.map(({ to, label, icon }) => (
        <NavLink key={to} to={to} end className={linkClass}>
          <i aria-hidden="true" className={`pi ${icon}`} />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
