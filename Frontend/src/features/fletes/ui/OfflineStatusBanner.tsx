import { useState } from 'react'
import { useOfflineStatus } from '../../../shared/offline'
import { cn } from '../../../shared/lib/utils'
import { Spinner } from '../../../shared/ui/LoadingSpinner'
import { useOfflineConflicts, usePendingOutboxCount } from '../data/offlinePending'
import { getDefaultOfflineFletesService } from '../data/offlineService'
import { offlineBannerModelOf, type OfflineBannerTone } from './offlinePresentation'

const toneClass: Record<OfflineBannerTone, string> = {
  amber: 'border-amber-200 bg-amber-50 text-amber-900',
  red: 'border-red-200 bg-red-50 text-red-900',
  blue: 'border-blue-200 bg-blue-50 text-blue-900',
}

const actionClass: Record<OfflineBannerTone, string> = {
  amber:
    'border-amber-300 bg-white text-amber-900 hover:bg-amber-100 focus-visible:ring-amber-500',
  red: 'border-red-300 bg-white text-red-800 hover:bg-red-100 focus-visible:ring-red-500',
  blue: 'border-blue-300 bg-white text-blue-800 hover:bg-blue-100 focus-visible:ring-blue-500',
}

type Props = {
  /** Solo las pantallas con diálogo global de conflictos ofrecen abrir el conflicto. */
  onOpenConflict?: () => void
  className?: string
}

/**
 * Barra global de conexión y sincronización. Distingue cliente sin internet de servidor con
 * problemas, muestra el conteo de cambios pendientes, el progreso de sincronización, conflictos
 * en pausa y las acciones manuales «Reintentar» / «Sincronizar ahora». Cuando la app está en
 * línea y no hay nada pendiente no renderiza nada para no simular un estado offline.
 */
export function OfflineStatusBanner({ onOpenConflict, className }: Props) {
  const service = getDefaultOfflineFletesService()
  const connection = service.core.connection
  const snapshot = useOfflineStatus(connection)
  const pendingCount = usePendingOutboxCount(service)
  const conflicts = useOfflineConflicts(service)
  const [retrying, setRetrying] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const model = offlineBannerModelOf({
    connection: snapshot,
    pendingCount,
    conflictCount: conflicts.length,
  })

  if (model === null) return null

  const busy = retrying || snapshot.syncing

  const handleRetry = async () => {
    if (busy) return
    setRetrying(true)
    setActionError(null)
    try {
      const healthy = await connection.checkHealth()
      if (healthy) await service.runSyncNow()
    } catch {
      setActionError('No pudimos reintentar la conexión. Inténtalo de nuevo.')
    } finally {
      setRetrying(false)
    }
  }

  const handleSyncNow = async () => {
    if (busy) return
    setRetrying(true)
    setActionError(null)
    try {
      await service.runSyncNow()
    } catch {
      setActionError('No pudimos sincronizar los cambios. Inténtalo de nuevo.')
    } finally {
      setRetrying(false)
    }
  }

  const iconClass =
    model.kind === 'offline'
      ? 'pi-wifi'
      : model.kind === 'server'
        ? 'pi-exclamation-triangle'
        : model.kind === 'conflict'
          ? 'pi-exclamation-circle'
          : model.kind === 'syncing'
            ? 'pi-sync'
            : 'pi-cloud-upload'

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn('border-b px-4 py-2 text-sm', toneClass[model.tone], className)}
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-2">
          <i
            aria-hidden="true"
            className={cn(
              'pi shrink-0 text-base',
              iconClass,
              model.kind === 'syncing' && 'animate-spin',
            )}
          />
          <div className="min-w-0">
            <p className="m-0 font-semibold">{model.title}</p>
            <p className="m-0 text-xs leading-snug">{model.description}</p>
            {model.pendingText !== null && model.kind !== 'pending' && (
              <p className="m-0 mt-0.5 text-xs font-medium tabular-nums">
                {model.pendingText}
              </p>
            )}
            {model.conflictText !== null && model.kind !== 'conflict' && (
              <p className="m-0 mt-0.5 text-xs font-medium">{model.conflictText}</p>
            )}
            {actionError !== null && (
              <p className="m-0 mt-1 text-xs font-medium">{actionError}</p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {model.syncing && <Spinner className="text-base" />}
          {model.showConflictAction && onOpenConflict !== undefined && (
            <button
              type="button"
              onClick={onOpenConflict}
              className={cn(
                'inline-flex min-h-12 items-center justify-center rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
                actionClass[model.tone],
              )}
            >
              Revisar conflicto
            </button>
          )}
          {model.showSyncNow && (
            <button
              type="button"
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={() => {
                void handleSyncNow()
              }}
              className={cn(
                'inline-flex min-h-12 items-center justify-center gap-2 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60',
                actionClass[model.tone],
              )}
            >
              {retrying && <Spinner className="text-base" />}
              <span>Sincronizar ahora</span>
            </button>
          )}
          {model.showRetry && (
            <button
              type="button"
              disabled={busy}
              aria-busy={busy || undefined}
              onClick={() => {
                void handleRetry()
              }}
              className={cn(
                'inline-flex min-h-12 items-center justify-center gap-2 rounded-md border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60',
                actionClass[model.tone],
              )}
            >
              {retrying && <Spinner className="text-base" />}
              <span>Reintentar</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
