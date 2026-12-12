/**
 * Confirmación compartida para eliminar un abono o un gasto. El padre conserva el estado `open`;
 * Cancelar, Escape y el fondo cierran por `onCancel`, y solo el botón explícito confirma.
 */

import { Button } from 'primereact/button'
import { Dialog } from 'primereact/dialog'

type Props = {
  /** `true` mientras hay algo a la espera de confirmación. */
  open: boolean
  /** La pregunta, con el rótulo que el chofer ve en pantalla: «¿Eliminar Gasto 2?». */
  title: string
  /** Qué se lleva y qué no, en una línea. */
  description: string
  /** El texto del botón que sí borra. */
  confirmLabel: string
  /** Confirmación aceptada: el padre borra y cierra. */
  onConfirm: () => void
  /** Cancelación, por el botón, Escape o el fondo: el padre no borra nada y cierra. */
  onCancel: () => void
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
}: Props) {
  // PrimeReact desactiva Escape con `closable={false}`: ocultamos la X por separado.
  return (
    <Dialog
      visible={open}
      onHide={onCancel}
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
            className="min-h-12"
            onClick={onCancel}
          />
          <Button
            type="button"
            label={confirmLabel}
            severity="danger"
            className="min-h-12 border-(--red-600) bg-(--red-600) hover:border-(--red-700) hover:bg-(--red-700)"
            onClick={onConfirm}
          />
        </div>
      }
    >
      <p className="m-0 text-sm">{description}</p>
    </Dialog>
  )
}
