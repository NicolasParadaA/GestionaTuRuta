import { useRef, useState } from 'react'
import { Button } from 'primereact/button'
import { Dialog } from 'primereact/dialog'
import { Spinner } from '../../../components/ui/LoadingSpinner'

type Props = {
  /** `true` while an action waits for confirmation. */
  open: boolean
  title: string
  description: string
  confirmLabel: string
  /** A destructive action uses the red PrimeReact button. */
  tone?: 'danger' | 'primary'
  /** API or network failure shown inside the dialog without closing it. */
  errorMessage?: string | null
  onConfirm: () => void | Promise<void>
  onCancel: () => void
}

/**
 * Confirmation dialog shared by deactivate and reactivate. Cancel, Escape and the backdrop close
 * without changing anything; only the explicit confirm button runs the action.
 */
export function ConfirmUserDialog({
  open,
  title,
  description,
  confirmLabel,
  tone = 'primary',
  errorMessage,
  onConfirm,
  onCancel,
}: Props) {
  const [pending, setPending] = useState(false)
  const pendingRef = useRef(false)

  const handleConfirm = async () => {
    if (pendingRef.current) return
    pendingRef.current = true
    setPending(true)
    try {
      await onConfirm()
    } finally {
      pendingRef.current = false
      setPending(false)
    }
  }

  const handleCancel = () => {
    if (pendingRef.current) return
    onCancel()
  }

  // PrimeReact disables Escape with `closable={false}`; hide the X separately to keep 48 px targets.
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
      header={title}
      className="w-11/12 max-w-md"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            label="Cancelar"
            severity="secondary"
            outlined
            disabled={pending}
            className="min-h-12"
            onClick={handleCancel}
          />
          <Button
            type="button"
            disabled={pending}
            aria-busy={pending || undefined}
            {...(tone === 'danger' ? { severity: 'danger' as const } : {})}
            className="inline-flex min-h-12 items-center justify-center gap-2"
            onClick={handleConfirm}
          >
            {pending && <Spinner className="text-base" />}
            <span>{confirmLabel}</span>
          </Button>
        </div>
      }
    >
      {errorMessage !== undefined && errorMessage !== null && errorMessage !== '' && (
        <p
          role="alert"
          className="mt-0 mb-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {errorMessage}
        </p>
      )}
      <p className="m-0 text-sm text-gray-700">{description}</p>
    </Dialog>
  )
}
