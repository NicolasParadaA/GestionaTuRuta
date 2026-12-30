import { useState } from 'react'
import { cn } from '../../../shared/lib/utils'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { getDefaultOfflineFletesService } from '../../fletes'
import { logoutErrorMessageOf } from '../data/authApi'
import { useLogoutMutation } from '../data/authQueries'
import { useLogoutPendingCount } from '../data/offlineAuthHooks'
import { isOfflineLogoutBlockedError } from '../data/offlineSession'
import { LogoutPendingDialog } from './LogoutPendingDialog'
import { logoutSyncRemainingMessageOf } from './logoutMessages'

type Props = {
  /** En cabeceras móviles se muestra solo el icono con nombre accesible «Cerrar sesión». */
  compact?: boolean
  className?: string
}

/**
 * Control accesible «Cerrar sesión» exclusivo de Inicio. Pide confirmación antes de cerrar la
 * sesión; con cambios pendientes en la cola offline bloquea el cierre, explica el conteo y
 * ofrece «Sincronizar ahora» o «Cancelar» sin descartar nada. Si no hay pendientes, al confirmar
 * llama a la API, limpia la copia local de la cuenta, vacía la caché de consultas y navega a
 * `/login`. Cualquier error conserva la sesión y se muestra dentro del diálogo para reintentar.
 */
export function LogoutButton({ compact = false, className }: Props) {
  const logout = useLogoutMutation()
  const pendingCount = useLogoutPendingCount()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [pendingCountOverride, setPendingCountOverride] = useState<number | null>(null)
  const [syncingNow, setSyncingNow] = useState(false)
  const [syncNowError, setSyncNowError] = useState<string | null>(null)
  const logoutPending = logout.isPending
  const effectivePendingCount = pendingCountOverride ?? pendingCount
  const blockedByPending = effectivePendingCount > 0
  const errorMessage = logout.isError ? logoutErrorMessageOf(logout.error) : null

  const openConfirm = () => {
    if (logoutPending || syncingNow) return
    if (logout.isError) logout.reset()
    setPendingCountOverride(null)
    setSyncNowError(null)
    setConfirmOpen(true)
  }

  const cancelConfirm = () => {
    if (logoutPending || syncingNow) return
    setConfirmOpen(false)
    setPendingCountOverride(null)
    setSyncNowError(null)
    if (logout.isError) logout.reset()
  }

  const confirmLogout = async () => {
    if (logoutPending) return
    if (logout.isError) logout.reset()
    try {
      await logout.mutateAsync()
      setConfirmOpen(false)
    } catch (error) {
      if (isOfflineLogoutBlockedError(error)) {
        logout.reset()
        setPendingCountOverride(error.pendingCount)
        setSyncNowError(null)
      }
      // Cualquier otro error queda visible dentro del diálogo para reintentar.
    }
  }

  const handleSyncNow = async () => {
    if (syncingNow) return
    setSyncingNow(true)
    setSyncNowError(null)
    if (logout.isError) logout.reset()
    const service = getDefaultOfflineFletesService()
    try {
      await service.runSyncNow()
      const remaining = await service.pendingCountForActive()
      setPendingCountOverride(remaining)
      if (remaining > 0) {
        setSyncNowError(logoutSyncRemainingMessageOf(remaining))
      }
    } catch {
      setSyncNowError(
        'No pudimos sincronizar los cambios. Revisa tu conexión e inténtalo de nuevo.',
      )
    } finally {
      setSyncingNow(false)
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
            disabled={logoutPending}
            aria-busy={logoutPending || undefined}
            onClick={openConfirm}
            className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <i aria-hidden="true" className="pi pi-sign-out text-base" />
          </button>
        ) : (
          <button
            type="button"
            disabled={logoutPending}
            aria-busy={logoutPending || undefined}
            onClick={openConfirm}
            className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-md border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <i aria-hidden="true" className="pi pi-sign-out text-sm" />
            <span>Cerrar sesión</span>
          </button>
        )}
      </span>
      {confirmOpen && !blockedByPending && (
        <ConfirmDialog
          open
          title="¿Cerrar sesión?"
          description="Tendrás que iniciar sesión de nuevo para usar la aplicación."
          confirmLabel="Sí, cerrar sesión"
          errorMessage={errorMessage}
          onConfirm={confirmLogout}
          onCancel={cancelConfirm}
        />
      )}
      {confirmOpen && blockedByPending && (
        <LogoutPendingDialog
          open
          pendingCount={effectivePendingCount}
          syncing={syncingNow}
          errorMessage={syncNowError}
          onSyncNow={() => {
            void handleSyncNow()
          }}
          onCancel={cancelConfirm}
        />
      )}
    </>
  )
}
