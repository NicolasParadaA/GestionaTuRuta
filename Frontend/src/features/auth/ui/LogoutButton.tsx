import { Spinner } from '../../../components/ui/LoadingSpinner'
import { cn } from '../../../lib/utils'
import { useLogoutMutation } from '../data/authQueries'

type Props = {
  /** En cabeceras móviles se muestra solo el icono con nombre accesible «Cerrar sesión». */
  compact?: boolean
  className?: string
}

/**
 * Control accesible «Cerrar sesión» presente en la barra superior de escritorio y en las
 * cabeceras de cada pantalla en móvil. Cierra la sesión en la API, limpia la caché de consultas
 * y lleva a `/login`; mientras la API responde se deshabilita con spinner.
 */
export function LogoutButton({ compact = false, className }: Props) {
  const logout = useLogoutMutation()
  const pending = logout.isPending

  const handleLogout = () => {
    if (pending) return
    logout.mutate()
  }

  if (compact) {
    return (
      <button
        type="button"
        aria-label="Cerrar sesión"
        title="Cerrar sesión"
        disabled={pending}
        aria-busy={pending || undefined}
        onClick={handleLogout}
        className={cn(
          'inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60',
          className,
        )}
      >
        {pending ? (
          <Spinner className="text-base" />
        ) : (
          <i aria-hidden="true" className="pi pi-sign-out text-base" />
        )}
      </button>
    )
  }

  return (
    <button
      type="button"
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={handleLogout}
      className={cn(
        'inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60',
        className,
      )}
    >
      {pending ? (
        <Spinner className="text-sm" />
      ) : (
        <i aria-hidden="true" className="pi pi-sign-out text-sm" />
      )}
      <span>Cerrar sesión</span>
    </button>
  )
}
