import { Navigate, useLocation } from 'react-router'
import { LoginScreen } from './LoginScreen'
import { SessionGate } from './SessionGate'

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

/**
 * Ruta `/login`. Comprueba la sesión actual: si ya hay sesión válida redirige a la ruta original
 * (o a Inicio), si no hay sesión muestra el formulario y un error de red permite reintentar sin
 * confundir la caída con un cierre de sesión.
 */
export function LoginRoute() {
  const location = useLocation()

  return (
    <SessionGate>
      {(user) =>
        user !== null ? (
          <Navigate to={returnPathOf(location.state as LoginLocationState)} replace />
        ) : (
          <LoginScreen />
        )
      }
    </SessionGate>
  )
}
