import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { LoadErrorState } from '../../../components/ui/LoadErrorState'
import { LoadingState } from '../../../components/ui/LoadingSpinner'
import { useLoadErrorState } from '../../fletes/data/useLoadErrorState'
import { useSessionQuery } from '../data/authQueries'

/** Encabezado de verificación de sesión para las pantallas de carga/error. */
function SessionGateFrame({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gray-50 px-4 py-8 text-gray-900">
      <div className="w-full max-w-md">{children}</div>
    </main>
  )
}

/**
 * Puerta de las rutas protegidas. Mientras se consulta `/auth/me` muestra una carga accesible; si
 * la consulta falla por red o servidor ofrece «Reintentar» en vez de expulsar al usuario; sin
 * sesión redirige a `/login` guardando la ruta original para volver después de entrar.
 */
export function RequireAuth() {
  const location = useLocation()
  const session = useSessionQuery()
  const loadError = useLoadErrorState([session])

  if (loadError.failed) {
    return (
      <SessionGateFrame>
        <LoadErrorState
          headingLevel={1}
          title="No pudimos verificar tu sesión"
          message={loadError.message}
          retrying={loadError.retrying}
          onRetry={loadError.retry}
        />
      </SessionGateFrame>
    )
  }

  if (session.isPending) {
    return (
      <SessionGateFrame>
        <LoadingState label="Cargando sesión" />
      </SessionGateFrame>
    )
  }

  if (session.data === null || session.data === undefined) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    )
  }

  return <Outlet />
}
