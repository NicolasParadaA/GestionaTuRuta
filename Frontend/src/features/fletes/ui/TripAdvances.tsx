import { useRef, useState } from 'react'
import { CirclePlus, Trash2 } from 'lucide-react'
import { newId } from '../../../lib/id'
import { formatDecimal, parseDecimal } from '../../../lib/number'
import type { Advance } from '../domain/advance'
import { fieldControl, fieldLabel, fieldWrapper } from './fieldStyles'

/**
 * El bloque de abonos del flete (A1, A2): la plata que la empresa entregó para este viaje,
 * anotada dentro del mismo formulario que el resto de los datos.
 *
 * Cada abono es un `fieldset` con su propio `legend` —«Abono 1», «Abono 2»…— porque los tres
 * datos se llaman igual en todos: sin el grupo, «Fecha del abono» nombraría a la vez al primero y
 * al segundo, y quien busca el control por su nombre accesible —una prueba, un lector de pantalla
 * con navegación por grupos— no sabría de cuál se trata.
 *
 * Los controles son no controlados a propósito, como los del flete: el valor que se muestra es el
 * que se guardó, y lo que el chofer escribe queda en el campo. Por eso el monto se lee con
 * `parseDecimal` en cada tecla y nunca se vuelve a formatear mientras se escribe: reformatear
 * «1500» a «1.500» a media palabra convierte la siguiente tecla en otro número.
 *
 * Eliminar un abono (A5, A6) pide confirmación en un `<dialog>` nativo: el navegador se encarga del
 * foco y de que Escape cancele, y el abono solo sale de la lista cuando se confirma. Cancelar no
 * toca nada, así que el abono que se estaba mirando sigue ahí con sus tres datos.
 */

type Props = {
  advances: readonly Advance[]
  onChange: (advances: Advance[]) => void
}

/** Largo del concepto del abono, con el mismo criterio que los textos del flete. */
const conceptLimit = 120

/** Un abono recién empezado: identidad nueva y los tres datos vacíos. */
export function newAdvance(): Advance {
  return { id: newId(), date: '', concept: '', amount: null }
}

/** Botón de cancelar del diálogo: no borra nada, así que no lleva el color de error. */
const cancelButton =
  'inline-flex min-h-md-12 items-center justify-center rounded-full border border-outline px-md-6 text-title-medium text-primary'

/** Botón que confirma la eliminación: el color de error dice que lo que sigue no se deshace. */
const confirmButton =
  'inline-flex min-h-md-12 items-center justify-center rounded-full bg-error px-md-6 text-title-medium text-on-error'

export function TripAdvances({ advances, onChange }: Props) {
  /** Reemplaza un dato del abono que se está escribiendo y deja los demás como están. */
  const update = (id: string, patch: Partial<Advance>) => {
    onChange(advances.map((advance) => (advance.id === id ? { ...advance, ...patch } : advance)))
  }

  const confirmation = useRef<HTMLDialogElement>(null)

  /** El abono cuya eliminación está a la espera de confirmación; `null` cuando no hay ninguna. */
  const [deletingId, setDeletingId] = useState<string | null>(null)

  /** La posición que el chofer ve en el rótulo del grupo: el del `legend`, «Abono 2» y no un id. */
  const deletingPosition = advances.findIndex((advance) => advance.id === deletingId) + 1

  /** Abre la confirmación sin borrar nada todavía. */
  const askDelete = (id: string) => {
    setDeletingId(id)
    confirmation.current?.showModal()
  }

  /** Cierra la confirmación sin borrar: el abono se queda como estaba. */
  const cancelDelete = () => {
    confirmation.current?.close()
    setDeletingId(null)
  }

  /** Confirmación aceptada: sale de la lista ese abono y solo ese. */
  const confirmDelete = () => {
    onChange(advances.filter((advance) => advance.id !== deletingId))
    cancelDelete()
  }

  return (
    <div className="grid gap-md-3">
      <h2 className="text-title-medium text-on-surface">Abonos</h2>
      <p className="text-body-medium text-on-surface-variant">
        La plata que la empresa te dio para este viaje. Los depósitos se realizan fuera de la
        aplicación. Aquí solo se anotan.
      </p>

      {advances.map((advance, index) => (
        <fieldset
          key={advance.id}
          className="grid gap-md-4 rounded-md border border-outline-variant p-md-4"
        >
          <legend className="px-md-1 text-label-large text-on-surface-variant">
            Abono {index + 1}
          </legend>

          <div className="grid grid-cols-1 gap-md-4 sm:grid-cols-2 sm:gap-x-md-3">
            <div className={fieldWrapper}>
              <label htmlFor={`${advance.id}-date`} className={fieldLabel}>
                Fecha del abono
              </label>
              <input
                id={`${advance.id}-date`}
                type="date"
                defaultValue={advance.date}
                onChange={(event) => update(advance.id, { date: event.currentTarget.value })}
                className={fieldControl}
              />
            </div>

            <div className={fieldWrapper}>
              <label htmlFor={`${advance.id}-concept`} className={fieldLabel}>
                Concepto del abono
              </label>
              <input
                id={`${advance.id}-concept`}
                type="text"
                maxLength={conceptLimit}
                spellCheck={false}
                placeholder="Ej.: peaje y petróleo"
                defaultValue={advance.concept}
                onChange={(event) => update(advance.id, { concept: event.currentTarget.value })}
                className={fieldControl}
              />
            </div>

            <div className={`${fieldWrapper} col-span-full`}>
              <label htmlFor={`${advance.id}-amount`} className={fieldLabel}>
                Monto recibido (CLP)
              </label>
              <input
                id={`${advance.id}-amount`}
                type="text"
                inputMode="numeric"
                placeholder="Por completar"
                defaultValue={advance.amount === null ? '' : formatDecimal(advance.amount)}
                onChange={(event) =>
                  update(advance.id, { amount: parseDecimal(event.currentTarget.value) })
                }
                className={fieldControl}
              />
            </div>
          </div>

          {/* `type="button"` por la misma razón que el de agregar: dentro del formulario, un botón
              sin tipo envía el flete. */}
          <button
            type="button"
            onClick={() => askDelete(advance.id)}
            className="inline-flex min-h-md-12 items-center gap-md-2 justify-self-start rounded-full px-md-2 text-label-large text-error"
          >
            <Trash2 aria-hidden="true" className="size-4" />
            Eliminar abono {index + 1}
          </button>
        </fieldset>
      ))}

      {/*
       * `type="button"` no es decorativo: este botón vive dentro del formulario del flete y, sin él,
       * el navegador lo tomaría como el botón de envío y agregar un abono guardaría el flete.
       */}
      <button
        type="button"
        onClick={() => onChange([...advances, newAdvance()])}
        className="inline-flex min-h-md-12 items-center justify-center gap-md-2 rounded-full border border-outline px-md-6 text-title-medium text-primary"
      >
        <CirclePlus aria-hidden="true" className="size-5" />
        Agregar otro abono
      </button>

      {/* Diálogo nativo: se queda con el foco, atrapa el tabulador y Escape lo cierra como cancelar. */}
      <dialog
        ref={confirmation}
        aria-labelledby="advance-delete-title"
        onCancel={cancelDelete}
        onClose={() => setDeletingId(null)}
        /* `m-auto` no es decorativo: el `<dialog>` abierto con `showModal()` se centra porque el
           navegador le pone `margin: auto`, y el reset de Tailwind borra todos los márgenes. Sin esta
           clase la confirmación aparece arriba a la izquierda. */
        className="m-auto max-h-[calc(100dvh-2rem)] overflow-y-auto max-w-sm rounded-md border border-outline-variant bg-surface-container-lowest p-md-4 text-on-surface backdrop:bg-scrim/40"
      >
        <h2 id="advance-delete-title" className="text-title-medium text-on-surface">
          ¿Eliminar Abono {deletingPosition}?
        </h2>
        <p className="mt-md-2 text-body-medium text-on-surface-variant">
          Se quita solo de este flete. Los demás abonos y los datos del viaje quedan como están.
        </p>
        <div className="mt-md-4 flex flex-wrap justify-end gap-md-2">
          <button type="button" onClick={cancelDelete} className={cancelButton}>
            Cancelar
          </button>
          <button type="button" onClick={confirmDelete} className={confirmButton}>
            Sí, eliminar abono
          </button>
        </div>
      </dialog>
    </div>
  )
}
