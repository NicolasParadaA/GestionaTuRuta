import { Button } from 'primereact/button'
import { Dialog } from 'primereact/dialog'
import { Spinner } from '../../../shared/ui/LoadingSpinner'
import { logoutPendingDescriptionOf } from './logoutMessages'

type Props = {
  open: boolean
  pendingCount: number
  syncing: boolean
  errorMessage: string | null
  onSyncNow: () => void
  onCancel: () => void
}

/**
 * Diálogo de cierre de sesión bloqueado por cambios pendientes de sincronizar. Explica el conteo
 * y ofrece «Sincronizar ahora» o «Cancelar»; nunca descarta cambios locales en silencio.
 */
export function LogoutPendingDialog({
  open,
  pendingCount,
  syncing,
  errorMessage,
  onSyncNow,
  onCancel,
}: Props) {
  const handleCancel = () => {
    if (syncing) return
    onCancel()
  }

  return (
    <Dialog
      visible={open}
      onHide={handleCancel}
      modal
      dismissableMask
      closeOnEscape
      closable
      showCloseIcon={false}
      draggable={false}
      resizable={false}
      header="¿Cerrar sesión?"
      className="w-11/12 max-w-md"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            label="Cancelar"
            severity="secondary"
            outlined
            disabled={syncing}
            className="min-h-12"
            onClick={handleCancel}
          />
          <Button
            type="button"
            disabled={syncing}
            aria-busy={syncing || undefined}
            className="inline-flex min-h-12 items-center justify-center gap-2"
            onClick={onSyncNow}
          >
            {syncing && <Spinner className="text-base" />}
            <span>Sincronizar ahora</span>
          </Button>
        </div>
      }
    >
      {errorMessage !== null && errorMessage !== '' && (
        <p
          role="alert"
          className="mt-0 mb-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
        >
          {errorMessage}
        </p>
      )}
      <p className="m-0 text-sm text-gray-700">
        {logoutPendingDescriptionOf(pendingCount)}
      </p>
    </Dialog>
  )
}
