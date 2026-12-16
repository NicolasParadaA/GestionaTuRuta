import { Outlet } from 'react-router'
import { TopBar } from './TopBar'

/**
 * Armazón de la aplicación: barra superior de escritorio, contenido activo y enlace de salto.
 * En móvil no hay barra global ni barra inferior fija: cada pantalla muestra su encabezado y
 * sus acciones locales. Desde `lg` (1024 px) aparece la barra superior con los cuatro destinos.
 */
export function RootLayout() {
  return (
    <div className="min-h-dvh bg-gray-50 text-gray-900">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-blue-700 focus:shadow-md"
      >
        Saltar al contenido
      </a>

      <TopBar />

      <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-6xl lg:px-6 lg:py-8">
        <Outlet />
      </main>
    </div>
  )
}
