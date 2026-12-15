import { NavLink } from 'react-router'
import { destinations } from './navigation'

/**
 * Rail de navegación lateral para escritorio (`design/trucker-notebook/07-material-desktop.html`):
 * los mismos cuatro destinos que la barra inferior, fijos a la izquierda desde `lg` (1024 px).
 *
 * Es un `<nav>` real con `NavLink` y `end`, igual que `BottomNav`: el destino activo lo decide la
 * URL y `aria-current="page"` lo pinta con el mismo estado `aria-[current=page]` de la barra
 * inferior. Cada destino conserva un objetivo táctil de al menos 48 px (64 px, como el artboard).
 */
const linkClass =
  'p-button p-component p-button-text flex min-h-16 w-full flex-col items-center justify-center gap-1 px-1 py-2 text-xs text-on-surface-variant aria-[current=page]:bg-primary-container aria-[current=page]:text-on-primary-container'

export function NavRail() {
  return (
    <nav
      aria-label="Navegación principal"
      className="hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-24 lg:shrink-0 lg:flex-col lg:gap-md-2 lg:self-start lg:overflow-y-auto lg:border-r lg:border-outline-variant lg:bg-surface-container lg:px-md-2 lg:py-md-4"
    >
      {destinations.map(({ to, label, icon }) => (
        <NavLink key={to} to={to} end className={linkClass}>
          <i aria-hidden="true" className={`pi ${icon} text-2xl`} />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}
