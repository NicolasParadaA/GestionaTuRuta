import { Link, useLocation } from 'react-router'
import { cn } from '../../../shared/lib/utils'

const tabClass = (active: boolean): string =>
  cn(
    'flex h-12 min-h-12 w-full min-w-0 items-center justify-center rounded-md px-3 text-xs font-medium transition-colors',
    active ? 'bg-blue-600 text-white' : 'text-gray-600 hover:text-gray-900',
  )

/**
 * Pestañas locales de «fletes»: «Nuevo flete» y «Ver mis fletes».
 *
 * La activa se deriva de la ruta actual: en el alta `/fletes/nuevo` lo está «Nuevo flete» y en la
 * lista o en el editor de un flete (`/fletes/:id/editar`) lo está «Ver mis fletes». Se reutilizan
 * en la lista y en el formulario del flete con el mismo ancho, alto y posición móvil; ambas
 * pestañas mantienen objetivos táctiles de 48 px (`h-12`) y usan `replace` para alternar sin
 * apilar entradas en el historial del navegador.
 */
export function FletesSectionTabs({
  ariaLabel = 'Navegación principal',
}: {
  /** Rótulo accesible del `<nav>`. */
  ariaLabel?: string
}) {
  const { pathname } = useLocation()
  const newActive = pathname === '/fletes/nuevo'
  const listActive = !newActive

  return (
    <nav
      aria-label={ariaLabel}
      className="grid w-full grid-cols-2 gap-1 rounded-md border border-gray-300 bg-gray-100 p-1"
    >
      <Link
        to="/fletes/nuevo"
        replace
        aria-current={newActive ? 'page' : undefined}
        className={tabClass(newActive)}
      >
        Nuevo flete
      </Link>
      <Link
        to="/fletes"
        replace
        aria-current={listActive ? 'page' : undefined}
        className={tabClass(listActive)}
      >
        Ver mis fletes
      </Link>
    </nav>
  )
}
