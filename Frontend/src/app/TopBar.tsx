import { Link, NavLink } from 'react-router'
import { LogoutButton } from '../features/auth/ui/LogoutButton'
import { topBarMetaOf } from '../lib/profile'
import { destinations } from './navigation'

/**
 * Barra superior de escritorio: marca, navegación principal e identidad del conductor.
 * Visible desde `lg` (1024 px); en móvil cada pantalla muestra su propio encabezado.
 */
const linkClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-2 text-xs font-medium transition-colors ${
    isActive
      ? 'bg-blue-50 text-blue-700'
      : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
  }`

export function TopBar() {
  return (
    <header className="hidden h-16 border-b border-gray-200 bg-white lg:block">
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-6 px-6">
        <div className="flex items-center gap-8">
          <Link to="/" className="text-xl font-semibold text-gray-900">
            GestionaTuRuta
          </Link>
          <nav aria-label="Navegación principal" className="flex items-center gap-1">
            {destinations.map(({ to, label }) => (
              <NavLink key={to} to={to} end className={linkClass}>
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-gray-500">{topBarMetaOf()}</span>
          <LogoutButton />
        </div>
      </div>
    </header>
  )
}
