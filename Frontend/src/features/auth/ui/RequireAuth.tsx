import { Navigate, Outlet, useLocation } from 'react-router'
import { SessionGate } from './SessionGate'

/**
 * Puerta de las rutas protegidas. Mientras se consulta `/auth/me` muestra la carga accesible; si
 * la consulta falla por red o servidor ofrece «Reintentar» en vez de expulsar al usuario; sin
 * sesión redirige a `/login` guardando la ruta original para volver después de entrar.
 */
export function RequireAuth() {
  const location = useLocation()

  return (
    <SessionGate>
      {(user) =>
        user === null ? (
          <Navigate
            to="/login"
            replace
            state={{ from: `${location.pathname}${location.search}` }}
          />
        ) : (
          <Outlet />
        )
      }
    </SessionGate>
  )
}
