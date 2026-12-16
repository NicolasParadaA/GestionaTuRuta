import { Link, useLocation } from 'react-router'
import { cn } from '../../../lib/utils'

const tabClass = (active: boolean): string =>
  cn(
    'flex min-h-12 items-center justify-center rounded-md px-3 py-2 text-xs font-medium transition-colors',
    active ? 'bg-blue-600 text-white' : 'text-gray-600 hover:text-gray-900',
  )

/**
 * Pestañas locales de «fletes» para móvil: «Nuevo flete» y «Ver mis fletes».
 *
 * La activa se deriva de la ruta actual: en la lista `/fletes` lo está «Ver mis fletes» y en el
 * alta `/fletes/nuevo` lo está «Nuevo flete». T5 reutiliza este mismo componente en el
 * formulario del flete; ambas pestañas mantienen objetivos táctiles de 48 px (`min-h-12`).
 */
export function FletesSectionTabs({ className }: { className?: string }) {
  const { pathname } = useLocation()
  const listActive = pathname === '/fletes'
  const newActive = pathname === '/fletes/nuevo'

  return (
    <nav
      aria-label="Navegación principal"
      className={cn(
        'grid grid-cols-2 gap-1 rounded-md border border-gray-300 bg-gray-100 p-1',
        className,
      )}
    >
      <Link
        to="/fletes/nuevo"
        aria-current={newActive ? 'page' : undefined}
        className={tabClass(newActive)}
      >
        Nuevo flete
      </Link>
      <Link
        to="/fletes"
        aria-current={listActive ? 'page' : undefined}
        className={tabClass(listActive)}
      >
        Ver mis fletes
      </Link>
    </nav>
  )
}
