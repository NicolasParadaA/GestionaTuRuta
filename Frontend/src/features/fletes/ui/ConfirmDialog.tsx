/**
 * La confirmación que pregunta antes de borrar algo de un flete.
 *
 * Es la misma para los abonos y para los gastos: el texto es lo único que cambia. Vive una sola vez
 * para que el día que cambie un rótulo no haya que cambiarlo en dos lugares, y para que las tres
 * salidas —cancelar, Escape y confirmar— estén en un solo sitio.
 *
 * Usa el `<dialog>` nativo con `showModal()`: se queda con el foco, atrapa el tabulador y cierra con
 * Escape sin que haya que programarlo. `open` es la fuente de verdad —el padre guarda qué registro
 * está a la espera— y este componente solo traduce ese estado a abrir y cerrar.
 */

import { useEffect, useId, useRef } from 'react'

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
  /** Cancelación, por el botón o por Escape: el padre no borra nada y cierra. */
  onCancel: () => void
}

/** Botón de cancelar: no borra nada, así que no lleva el color de error. */
const cancelButton =
  'inline-flex min-h-md-12 items-center justify-center rounded-full border border-outline px-md-6 text-title-medium text-primary'

/** Botón que confirma la eliminación: el color de error dice que lo que sigue no se deshace. */
const confirmButton =
  'inline-flex min-h-md-12 items-center justify-center rounded-full bg-error px-md-6 text-title-medium text-on-error'

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  onConfirm,
  onCancel,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)

  /** El identificador de la pregunta, para que el diálogo la anuncie como su nombre. */
  const titleId = useId()

  useEffect(() => {
    const element = dialog.current
    if (element === null) return

    // Se pregunta por `element.open` antes de abrir: `showModal()` sobre un diálogo ya abierto
    // lanza una excepción, y un doble clic no tiene por qué romper la pantalla.
    if (open && !element.open) element.showModal()
    if (!open && element.open) element.close()
  }, [open])

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={onCancel}
      /* `m-auto` no es decorativo: el `<dialog>` abierto con `showModal()` se centra porque el
         navegador le pone `margin: auto`, y el reset de Tailwind borra todos los márgenes. Sin esta
         clase la confirmación aparece arriba a la izquierda. */
      className="m-auto max-h-[calc(100dvh-2rem)] overflow-y-auto max-w-sm rounded-md border border-outline-variant bg-surface-container-lowest p-md-4 text-on-surface backdrop:bg-scrim/40"
    >
      <h2 id={titleId} className="text-title-medium text-on-surface">
        {title}
      </h2>
      <p className="mt-md-2 text-body-medium text-on-surface-variant">{description}</p>
      <div className="mt-md-4 flex flex-wrap justify-end gap-md-2">
        <button type="button" onClick={onCancel} className={cancelButton}>
          Cancelar
        </button>
        <button type="button" onClick={onConfirm} className={confirmButton}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  )
}
