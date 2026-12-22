import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { LoadErrorState } from '../../../components/ui/LoadErrorState'
import { LoadingState } from '../../../components/ui/LoadingSpinner'
import { useLoadErrorState } from '../../fletes/data/useLoadErrorState'
import { useSessionQuery } from '../data/authQueries'
import { LoginScreen } from './LoginScreen'

type LoginLocationState = {
  from?: unknown
  reason?: unknown
} | null

/** Ruta de retorno segura: interna, sin `//` y sin volver a `/login`. */
function returnPathOf(state: LoginLocationState): string {
  const from = state?.from
  if (typeof from !== 'string') return '/'
  if (!from.startsWith('/') || from.startsWith('//') || from.startsWith('/login')) return '/'
  return from
}

/** Encabezado de verificación de sesión para las pantallas de carga/error. */
function SessionGateFrame({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gray-50 px-4 py-8 text-gray-900">
      <div className="w-full max-w-md">{children}</div>
    </main>
  )
}

/**
 * Ruta `/login`. Comprueba la sesión actual: si ya hay sesión válida redirige a la ruta original
 * (o a Inicio), si no hay sesión muestra el formulario y un error de red permite reintentar sin
 * confundir la caída con un cierre de sesión.
 */
export function LoginRoute() {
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

  if (session.data !== null && session.data !== undefined) {
    return <Navigate to={returnPathOf(location.state as LoginLocationState)} replace />
  }

  return <LoginScreen />
}
