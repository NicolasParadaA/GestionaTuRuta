import { useState } from 'react'
import { cn } from '../../../shared/lib/utils'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { logoutErrorMessageOf } from '../data/authApi'
import { useLogoutMutation } from '../data/authQueries'

type Props = {
  /** En cabeceras móviles se muestra solo el icono con nombre accesible «Cerrar sesión». */
  compact?: boolean
  className?: string
}

/**
 * Control accesible «Cerrar sesión» exclusivo de Inicio. Pide confirmación antes de
 * cerrar la sesión; recién al confirmar llama a la API, limpia la caché de consultas y
 * navega a `/login`. Si el cierre falla, conserva la sesión y muestra el aviso dentro del
 * diálogo para reintentar sin cerrarlo.
 */
export function LogoutButton({ compact = false, className }: Props) {
  const logout = useLogoutMutation()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const pending = logout.isPending
  const errorMessage = logout.isError ? logoutErrorMessageOf(logout.error) : null

  const openConfirm = () => {
    if (pending) return
    if (logout.isError) logout.reset()
    setConfirmOpen(true)
  }

  const cancelConfirm = () => {
    if (pending) return
    setConfirmOpen(false)
    if (logout.isError) logout.reset()
  }

  const confirmLogout = async () => {
    if (pending) return
    if (logout.isError) logout.reset()
    try {
      await logout.mutateAsync()
      setConfirmOpen(false)
    } catch {
      // The mutation error stays visible inside the open dialog for retry.
    }
  }

  return (
    <>
      <span className={cn('relative inline-flex shrink-0', className)}>
        {compact ? (
          <button
            type="button"
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
            disabled={pending}
            aria-busy={pending || undefined}
            onClick={openConfirm}
            className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <i aria-hidden="true" className="pi pi-sign-out text-base" />
          </button>
        ) : (
          <button
            type="button"
            disabled={pending}
            aria-busy={pending || undefined}
            onClick={openConfirm}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <i aria-hidden="true" className="pi pi-sign-out text-sm" />
            <span>Cerrar sesión</span>
          </button>
        )}
      </span>
      <ConfirmDialog
        open={confirmOpen}
        title="¿Cerrar sesión?"
        description="Tendrás que iniciar sesión de nuevo para usar la aplicación."
        confirmLabel="Sí, cerrar sesión"
        errorMessage={errorMessage}
        onConfirm={confirmLogout}
        onCancel={cancelConfirm}
      />
    </>
  )
}
