import { useEffect } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { TopBar } from './TopBar'
import { OfflineAppStatus } from '../features/fletes'
import {
  clearCachedSessionOnly,
  clearOfflineSessionExpired,
  sessionQueryKey,
} from '../features/auth'
import {
  setActiveOfflineAccountId,
  useOfflineSessionState,
} from '../shared/offline'

/**
 * Armazón de la aplicación: barra superior de escritorio, contenido activo y enlace de salto.
 * En móvil no hay barra global ni barra inferior fija: cada pantalla muestra su encabezado y
 * sus acciones locales. Desde `lg` (1024 px) aparece la barra superior con los destinos.
 *
 * La barra de conexión/sincronización vive en el flujo normal antes de la barra superior y del
 * contenido, para ser visible en móvil y escritorio sin tapar cabeceras ni acciones. Si la
 * sincronización detecta un 401, se cierra solo la sesión en memoria y se navega a `/login`
 * conservando snapshots, outbox y conflictos para no perder trabajo pendiente.
 */
export function RootLayout() {
  const sessionState = useOfflineSessionState()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()
  const { pathname, search } = location

  useEffect(() => {
    if (!sessionState.sessionExpired) return
    queryClient.clear()
    queryClient.setQueryData(sessionQueryKey, null)
    void clearCachedSessionOnly().catch(() => undefined)
    setActiveOfflineAccountId(null)
    clearOfflineSessionExpired()
    if (pathname !== '/login') {
      navigate('/login', {
        replace: true,
        state: { reason: 'expired', from: `${pathname}${search}` },
      })
    }
  }, [sessionState.sessionExpired, pathname, search, navigate, queryClient])

  return (
    <div className="min-h-dvh bg-gray-50 text-gray-900">
      <a
        href="#contenido"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-blue-700 focus:shadow-md"
      >
        Saltar al contenido
      </a>

      <OfflineAppStatus />

      <TopBar />

      <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-6xl lg:px-6 lg:py-8">
        <Outlet />
      </main>
    </div>
  )
}
