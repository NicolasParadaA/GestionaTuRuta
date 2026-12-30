import { useState } from 'react'
import { Button } from 'primereact/button'
import { Dialog } from 'primereact/dialog'
import type { OfflineConflict } from '../../../shared/offline'
import { Spinner } from '../../../shared/ui/LoadingSpinner'
import { getDefaultOfflineFletesService } from '../data/offlineService'
import {
  conflictActionDescriptions,
  conflictActionLabels,
  conflictPresentationOf,
  type ConflictResolutionAction,
} from './offlinePresentation'

type Props = {
  conflict: OfflineConflict | null
  index: number
  total: number
  open: boolean
  onClose: () => void
  onResolved: () => void
}

const ACTION_ORDER: readonly ConflictResolutionAction[] = [
  'retry',
  'discard-local',
  'reload-server',
]

/** En escritorio la acción principal queda a la derecha; en móvil, arriba. */
const FOOTER_ACTIONS: readonly ConflictResolutionAction[] = [
  'reload-server',
  'discard-local',
  'retry',
]

const ACTION_BUTTON_CLASS =
  'inline-flex min-h-12 items-center justify-center gap-2'

/**
 * Diálogo global de conflictos de sincronización: muestra un conflicto a la vez con su contador,
 * la operación afectada, ambos estados y las diferencias. Las tres acciones llaman a
 * `offlineService.resolveConflict`; cerrar decide más tarde y mantiene la cola en pausa.
 */
export function OfflineConflictDialog({
  conflict,
  index,
  total,
  open,
  onClose,
  onResolved,
}: Props) {
  const service = getDefaultOfflineFletesService()
  const [pendingAction, setPendingAction] =
    useState<ConflictResolutionAction | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const pending = pendingAction !== null

  if (conflict === null) return null

  const presentation = conflictPresentationOf(conflict, index, total)

  const handleClose = () => {
    if (pending) return
    setErrorMessage(null)
    onClose()
  }

  const resolve = async (action: ConflictResolutionAction) => {
    if (pending) return
    setErrorMessage(null)
    setPendingAction(action)
    try {
      await service.resolveConflict(conflict.conflictId, action)
      setErrorMessage(null)
      onResolved()
    } catch {
      setErrorMessage(
        'No pudimos resolver el conflicto. Revisa tu conexión e inténtalo de nuevo.',
      )
    } finally {
      setPendingAction(null)
    }
  }

  return (
    <Dialog
      visible={open}
      onHide={handleClose}
      modal
      dismissableMask
      closeOnEscape
      closable
      showCloseIcon={false}
      draggable={false}
      resizable={false}
      header="Conflicto de sincronización"
      className="w-11/12 max-w-xl"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end">
          <Button
            type="button"
            label="Decidir después"
            severity="secondary"
            outlined
            disabled={pending}
            className="min-h-12"
            onClick={handleClose}
          />
          {FOOTER_ACTIONS.map((action) => (
            <Button
              key={action}
              type="button"
              disabled={pending}
              aria-busy={pendingAction === action || undefined}
              severity={
                action === 'discard-local'
                  ? 'danger'
                  : action === 'reload-server'
                    ? 'secondary'
                    : undefined
              }
              outlined={action === 'reload-server'}
              className={ACTION_BUTTON_CLASS}
              onClick={() => {
                void resolve(action)
              }}
            >
              {pendingAction === action && <Spinner className="text-base" />}
              <span>{conflictActionLabels[action]}</span>
            </Button>
          ))}
        </div>
      }
    >
      <div className="grid gap-4">
        {errorMessage !== null && (
          <p
            role="alert"
            className="m-0 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            {errorMessage}
          </p>
        )}

        <div className="min-w-0">
          <p className="m-0 text-xs font-medium text-gray-500 tabular-nums">
            {presentation.counterText}
          </p>
          <p className="m-0 mt-1 text-base font-semibold text-gray-900 wrap-break-word">
            {presentation.operationLabel}
            <span aria-hidden="true"> · </span>
            <span>{presentation.entityName}</span>
          </p>
          <p className="m-0 mt-1 text-sm text-gray-600">{presentation.reasonText}</p>
          {presentation.detail !== null && (
            <p className="m-0 mt-1 text-xs text-gray-500 wrap-break-word">
              Detalle del servidor: {presentation.detail}
            </p>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <section
            aria-label={presentation.localHeading}
            className="rounded-md border border-blue-200 bg-blue-50 p-3"
          >
            <h3 className="m-0 text-xs font-semibold uppercase tracking-wide text-blue-800">
              {presentation.localHeading}
            </h3>
            <p className="m-0 mt-1 text-sm text-blue-950 wrap-break-word">
              {presentation.localSummary}
            </p>
          </section>
          <section
            aria-label={presentation.serverHeading}
            className="rounded-md border border-gray-200 bg-gray-50 p-3"
          >
            <h3 className="m-0 text-xs font-semibold uppercase tracking-wide text-gray-700">
              {presentation.serverHeading}
            </h3>
            <p className="m-0 mt-1 text-sm text-gray-900 wrap-break-word">
              {presentation.serverSummary}
            </p>
          </section>
        </div>

        {presentation.differences.length > 0 && (
          <section aria-label="Diferencias entre tu cambio local y el servidor">
            <h3 className="m-0 text-sm font-semibold text-gray-900">Diferencias</h3>
            <ul className="mt-2 grid gap-2">
              {presentation.differences.map((difference, index) => (
                <li
                  key={`${difference.label}-${index}`}
                  className="rounded-md border border-gray-200 bg-white p-2 text-xs"
                >
                  <p className="m-0 font-semibold text-gray-900">
                    {difference.label}
                  </p>
                  <p className="m-0 mt-1 text-gray-700 wrap-break-word">
                    <span className="font-medium text-blue-800">Local:</span>{' '}
                    {difference.local}
                  </p>
                  <p className="m-0 mt-0.5 text-gray-700 wrap-break-word">
                    <span className="font-medium text-gray-700">Servidor:</span>{' '}
                    {difference.server}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <ul className="m-0 grid list-none gap-1 p-0 text-xs text-gray-600">
          {ACTION_ORDER.map((action) => (
            <li key={action}>
              <span className="font-semibold text-gray-800">
                {conflictActionLabels[action]}:
              </span>{' '}
              {conflictActionDescriptions[action]}
            </li>
          ))}
        </ul>
      </div>
    </Dialog>
  )
}
