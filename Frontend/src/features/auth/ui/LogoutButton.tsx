import { useId } from 'react'
import { Spinner } from '../../../components/ui/LoadingSpinner'
import { cn } from '../../../lib/utils'
import { logoutErrorMessageOf } from '../data/authApi'
import { useLogoutMutation } from '../data/authQueries'

type Props = {
  /** En cabeceras móviles se muestra solo el icono con nombre accesible «Cerrar sesión». */
  compact?: boolean
  className?: string
}

/**
 * Control accesible «Cerrar sesión» presente en la barra superior de escritorio y en las
 * cabeceras de cada pantalla en móvil. Cierra la sesión en la API, limpia la caché de consultas
 * y lleva a `/login`; mientras la API responde se deshabilita con spinner. Si el cierre falla,
 * conserva la sesión y muestra un aviso es-CL que desaparece al reintentar.
 */
export function LogoutButton({ compact = false, className }: Props) {
  const logout = useLogoutMutation()
  const errorId = useId()
  const pending = logout.isPending
  const errorMessage = logout.isError ? logoutErrorMessageOf(logout.error) : null

  const handleLogout = () => {
    if (pending) return
    if (logout.isError) logout.reset()
    logout.mutate()
  }

  return (
    <span className={cn('relative inline-flex shrink-0', className)}>
      {compact ? (
        <button
          type="button"
          aria-label="Cerrar sesión"
          title="Cerrar sesión"
          aria-describedby={errorMessage === null ? undefined : errorId}
          disabled={pending}
          aria-busy={pending || undefined}
          onClick={handleLogout}
          className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? (
            <Spinner className="text-base" />
          ) : (
            <i aria-hidden="true" className="pi pi-sign-out text-base" />
          )}
        </button>
      ) : (
        <button
          type="button"
          aria-describedby={errorMessage === null ? undefined : errorId}
          disabled={pending}
          aria-busy={pending || undefined}
          onClick={handleLogout}
          className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending ? (
            <Spinner className="text-sm" />
          ) : (
            <i aria-hidden="true" className="pi pi-sign-out text-sm" />
          )}
          <span>Cerrar sesión</span>
        </button>
      )}
      {errorMessage !== null && (
        <p
          id={errorId}
          role="alert"
          className="absolute right-0 top-full z-20 mt-2 w-max max-w-[min(18rem,calc(100vw-2rem))] rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-800 shadow-sm"
        >
          {errorMessage}
        </p>
      )}
    </span>
  )
}
