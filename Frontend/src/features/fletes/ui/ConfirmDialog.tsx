/**
 * Confirmación compartida para eliminar un abono o un gasto. El padre conserva el estado `open`;
 * Cancelar, Escape y el fondo cierran por `onCancel`, y solo el botón explícito confirma.
 */

import { useRef, useState } from 'react'
import { Button } from 'primereact/button'
import { Dialog } from 'primereact/dialog'
import { Spinner } from '../../../components/ui/LoadingSpinner'

type Props = {
  /** `true` mientras hay algo a la espera de confirmación. */
  open: boolean
  /** La pregunta, con el rótulo que el chofer ve en pantalla: «¿Eliminar Gasto 2?». */
  title: string
  /** Qué se lleva y qué no, en una línea. */
  description: string
  /** El texto del botón que sí borra. */
  confirmLabel: string
  /** Aviso de la API o de red que se muestra dentro del diálogo sin cambiar su nombre accesible. */
  errorMessage?: string | null
  /** Confirmación aceptada: el padre borra y cierra; si devuelve promesa, el diálogo espera. */
  onConfirm: () => void | Promise<void>
  /** Cancelación, por el botón, Escape o el fondo: el padre no borra nada y cierra. */
  onCancel: () => void
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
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

  // PrimeReact desactiva Escape con `closable={false}`: ocultamos la X por separado.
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
            severity="danger"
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
