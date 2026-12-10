import { CirclePlus, House, Receipt, Truck, type LucideIcon } from 'lucide-react'
import { NavLink } from 'react-router'
import { Button } from '../components/ui/button'

/**
 * Barra de navegación inferior del armazón (`.nav-bar` del artboard aprobado
 * `design/trucker-notebook/06-material-mobile.html`): los cuatro destinos de la aplicación.
 *
 * Desde la Historia 3b son cuatro: «Gastos» se suma como destino propio al lado de «Mis fletes»,
 * porque un gasto puede no ser de ningún viaje y necesita un lugar donde anotarse y mirarse.
 *
 * Es `NavLink` y no `Link` más estado local: el destino activo lo decide la URL, así que abrir
 * una URL pegada o volver con el botón «atrás» deja el destino correcto marcado sin código
 * extra. `end` reproduce la comparación exacta del artboard (`href === target`); sin él, `/fletes`
 * seguiría activo en `/fletes/nuevo` y se verían dos destinos a la vez.
 *
 * Cada destino es un `Button` de shadcn/ui con `asChild` sobre el `NavLink`: el control sigue
 * siendo un enlace —`role="link"`, `href`, clic del navegador— y el botón solo aporta la
 * superficie. Como `Slot` combina el `className` del botón con el del hijo como texto, el del
 * enlace tiene que ser una cadena; por eso el destino activo no cambia de clase sino que llega
 * por `aria-current="page"` —lo pone `NavLink`— y el CSS lo lee con `aria-[current=page]:…`.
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
  { to: '/gastos', label: 'Gastos', Icon: Receipt },
]

/**
 * Un destino: icono arriba y rótulo debajo, centrados como en el artboard, y el fondo tonal del
 * botón como única marca del destino activo. `h-auto`, `flex-col` y `text-xs` desarman la altura,
 * la fila y el tamaño de texto del botón de fábrica, que está pensado para una acción sola; el
 * ancho lo pone la columna de la grilla.
 */
/**
 * El destino de la barra. `h-auto` deja que el botón crezca con el icono y el rótulo —que van en
 * columna— y `min-h-12` garantiza que nunca baje de los 48 px que la app usa como objetivo táctil
 * (`h-12` de Tailwind es exactamente 3rem). Sin el mínimo, el alto quedaba a cargo del contenido.
 */
const linkClass =
  'h-auto min-h-12 w-full flex-col gap-1 text-xs text-on-surface-variant aria-[current=page]:bg-primary-container aria-[current=page]:text-on-primary-container'

export function BottomNav() {
  return (
    <nav
      aria-label="Navegación principal"
      className="fixed inset-x-0 bottom-0 z-30 mx-auto grid w-full max-w-sm grid-cols-4 gap-md-1 bg-surface-container px-md-2 pt-md-3 shadow-elevation-3 md:max-w-xl"
      // El área segura del teléfono no tiene token: se suma aquí al relleno inferior del
      // artboard (md-3). Su reserva en el contenido vive en `RootLayout`.
      style={{ paddingBottom: 'calc(var(--md-space-3) + env(safe-area-inset-bottom, 0px))' }}
    >
      {destinations.map(({ to, label, Icon }) => (
        <Button key={to} asChild variant="ghost" className={linkClass}>
          <NavLink to={to} end>
            <Icon aria-hidden="true" className="size-5" />
            <span>{label}</span>
          </NavLink>
        </Button>
      ))}
    </nav>
  )
}
