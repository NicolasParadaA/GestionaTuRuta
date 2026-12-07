import { CirclePlus, House, Truck, type LucideIcon } from 'lucide-react'
import { NavLink } from 'react-router'

/**
 * Barra de navegación inferior del armazón (`.nav-bar` del artboard aprobado
 * `design/trucker-notebook/06-material-mobile.html`): los tres destinos de la aplicación.
 *
 * Es `NavLink` y no `Link` más estado local: el destino activo lo decide la URL, así que abrir
 * una URL pegada o volver con el botón «atrás» deja la píldora en el destino correcto sin código
 * extra. `end` reproduce la comparación exacta del artboard (`href === target`); sin él, `/fletes`
 * seguiría activo en `/fletes/nuevo` y se verían dos píldoras a la vez.
 */

/** Un destino de la barra: ruta, rótulo del artboard e icono. */
type Destination = {
  to: string
  label: string
  Icon: LucideIcon
}

const destinations: readonly Destination[] = [
  { to: '/', label: 'Inicio', Icon: House },
  { to: '/fletes/nuevo', label: 'Nuevo flete', Icon: CirclePlus },
  { to: '/fletes', label: 'Mis fletes', Icon: Truck },
]

/** Enlace de destino: píldora arriba y rótulo debajo, centrados como en el artboard. */
const linkClass = (isActive: boolean): string =>
  `grid min-h-md-12 justify-items-center gap-md-1 pt-md-1 pb-md-2 text-label-medium no-underline ${
    isActive ? 'text-on-surface' : 'text-on-surface-variant'
  }`

/**
 * La píldora MD3, única marca visual del destino activo. Mide 48×32 px, el token `md-12` de ancho
 * (el artboard dibuja 64 px; no hay token para esa medida) por `md-8` de alto.
 */
const pillClass = (isActive: boolean): string =>
  `grid h-md-8 w-md-12 place-items-center rounded-full transition-colors ${
    isActive ? 'bg-primary-container text-on-primary-container' : 'bg-transparent'
  }`

export function BottomNav() {
  return (
    <nav
      aria-label="Navegación principal"
      className="fixed inset-x-0 bottom-0 z-30 mx-auto grid w-full max-w-sm grid-cols-3 gap-md-1 bg-surface-container px-md-2 pt-md-3 shadow-elevation-3"
      // El área segura del teléfono no tiene token: se suma aquí al relleno inferior del
      // artboard (md-3). Su reserva en el contenido vive en `RootLayout`.
      style={{ paddingBottom: 'calc(var(--md-space-3) + env(safe-area-inset-bottom, 0px))' }}
    >
      {destinations.map(({ to, label, Icon }) => (
        <NavLink key={to} to={to} end className={({ isActive }) => linkClass(isActive)}>
          {({ isActive }) => (
            <>
              <span className={pillClass(isActive)}>
                <Icon aria-hidden="true" className="size-md-6" />
              </span>
              <span>{label}</span>
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}
