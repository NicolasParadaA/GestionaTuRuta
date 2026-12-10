import { useState } from 'react'
import { CirclePlus, Trash2 } from 'lucide-react'
import { Button } from '../../../components/ui/button'
import { Input } from '../../../components/ui/input'
import { Label } from '../../../components/ui/label'
import { newId } from '../../../lib/id'
import { formatDecimal, parseDecimal } from '../../../lib/number'
import type { Advance } from '../domain/advance'
import { ConfirmDialog } from './ConfirmDialog'

/**
 * El bloque de abonos del flete (A1, A2): la plata que la empresa entregó para este viaje,
 * anotada dentro del mismo formulario que el resto de los datos.
 *
 * Cada abono es un `fieldset` con su propio `legend` —«Abono 1», «Abono 2»…— porque los tres
 * datos se llaman igual en todos: sin el grupo, «Fecha del abono» nombraría a la vez al primero y
 * al segundo, y quien busca el control por su nombre accesible —una prueba, un lector de pantalla
 * con navegación por grupos— no sabría de cuál se trata.
 *
 * Los controles son los de shadcn/ui (`Input`, `Label`, `Button`) y siguen no controlados a
 * propósito, como los del flete: el valor que se muestra es el que se guardó, y lo que el chofer
 * escribe queda en el campo. Por eso el monto se lee con `parseDecimal` en cada tecla y nunca se
 * vuelve a formatear mientras se escribe: reformatear «1500» a «1.500» a media palabra convierte
 * la siguiente tecla en otro número.
 *
 * Eliminar un abono (A5, A6) pide confirmación en el `Dialog` de shadcn/Radix (`ConfirmDialog`): el
 * abono solo sale de la lista cuando se confirma, y cancelar no toca nada, así que el abono que se
 * estaba mirando sigue ahí con sus tres datos.
 */

type Props = {
  advances: readonly Advance[]
  onChange: (advances: Advance[]) => void
}

/** Largo del concepto del abono, con el mismo criterio que los textos del flete. */
export const conceptLimit = 120

/** Un abono recién empezado: identidad nueva y los tres datos vacíos. */
export function newAdvance(): Advance {
  return { id: newId(), date: '', concept: '', amount: null }
}

export function TripAdvances({ advances, onChange }: Props) {
  /** Reemplaza un dato del abono que se está escribiendo y deja los demás como están. */
  const update = (id: string, patch: Partial<Advance>) => {
    onChange(advances.map((advance) => (advance.id === id ? { ...advance, ...patch } : advance)))
  }

  /** El abono cuya eliminación está a la espera de confirmación; `null` cuando no hay ninguna. */
  const [deletingId, setDeletingId] = useState<string | null>(null)

  /** La posición que el chofer ve en el rótulo del grupo: el del `legend`, «Abono 2» y no un id. */
  const deletingPosition = advances.findIndex((advance) => advance.id === deletingId) + 1

  /** Confirmación aceptada: sale de la lista ese abono y solo ese. */
  const confirmDelete = () => {
    onChange(advances.filter((advance) => advance.id !== deletingId))
    setDeletingId(null)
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
            <div className="grid gap-2">
              <Label htmlFor={`${advance.id}-date`}>Fecha del abono</Label>
              <Input
                id={`${advance.id}-date`}
                type="date"
                defaultValue={advance.date}
                onChange={(event) => update(advance.id, { date: event.currentTarget.value })}
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor={`${advance.id}-concept`}>Concepto del abono</Label>
              <Input
                id={`${advance.id}-concept`}
                type="text"
                maxLength={conceptLimit}
                spellCheck={false}
                placeholder="Ej.: peaje y petróleo"
                defaultValue={advance.concept}
                onChange={(event) => update(advance.id, { concept: event.currentTarget.value })}
              />
            </div>

            <div className="col-span-full grid gap-2">
              <Label htmlFor={`${advance.id}-amount`}>Monto recibido (CLP)</Label>
              <Input
                id={`${advance.id}-amount`}
                type="text"
                inputMode="numeric"
                placeholder="Por completar"
                defaultValue={advance.amount === null ? '' : formatDecimal(advance.amount)}
                onChange={(event) =>
                  update(advance.id, { amount: parseDecimal(event.currentTarget.value) })
                }
              />
            </div>
          </div>

          {/* `type="button"` por la misma razón que el de agregar: dentro del formulario, un botón
              sin tipo envía el flete. */}
          <Button
            type="button"
            variant="ghost"
            onClick={() => setDeletingId(advance.id)}
            className="justify-self-start text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <Trash2 aria-hidden="true" className="size-4" />
            Eliminar abono {index + 1}
          </Button>
        </fieldset>
      ))}

      {/*
       * `type="button"` no es decorativo: este botón vive dentro del formulario del flete y, sin él,
       * el navegador lo tomaría como el botón de envío y agregar un abono guardaría el flete.
       */}
      <Button
        type="button"
        variant="outline"
        onClick={() => onChange([...advances, newAdvance()])}
        className="w-full"
      >
        <CirclePlus aria-hidden="true" className="size-5" />
        Agregar otro abono
      </Button>

      <ConfirmDialog
        open={deletingId !== null}
        title={`¿Eliminar Abono ${deletingPosition}?`}
        description="Se quita solo de este flete. Los demás abonos y los datos del viaje quedan como están."
        confirmLabel="Sí, eliminar abono"
        onConfirm={confirmDelete}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  )
}
