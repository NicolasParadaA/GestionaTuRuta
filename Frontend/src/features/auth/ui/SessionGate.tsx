import type { ReactNode } from 'react'
import { LoadErrorState } from '../../../shared/ui/LoadErrorState'
import { LoadingState } from '../../../shared/ui/LoadingSpinner'
import { useLoadErrorState } from '../../../shared/lib/useLoadErrorState'
import { OfflineStatusBanner } from '../../fletes'
import { useSessionQuery } from '../data/authQueries'
import type { AuthUser } from '../data/authApi'

/** Encabezado de verificación de sesión para las pantallas de carga/error. */
function SessionGateFrame({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col bg-gray-50 text-gray-900">
      <OfflineStatusBanner />
      <div className="flex flex-1 items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">{children}</div>
      </div>
    </main>
  )
}

/**
 * Puerta compartida de verificación de sesión para `/login` y las rutas protegidas. Mientras se
 * consulta `/auth/me` muestra la carga accesible; si la consulta falla por red o servidor ofrece
 * «Reintentar» sin confundir la caída con un cierre de sesión. Cuando la sesión ya está resuelta
 * entrega el usuario (o `null`) al hijo para que cada ruta aplique su redirección.
 */
export function SessionGate({
  children,
}: {
  children: (user: AuthUser | null) => ReactNode
}) {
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

  return <>{children(session.data ?? null)}</>
}
