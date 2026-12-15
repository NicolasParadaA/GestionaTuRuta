import { Button } from 'primereact/button'
import { InputText } from 'primereact/inputtext'
import { formatDecimal, parseDecimal } from '../../../lib/number'
import type { Advance } from '../domain/advance'
import { conceptLimit } from './fieldLimits'

type Props = {
  advance: Advance
  /** La posición que el chofer ve en el rótulo del grupo: la del `legend`, «Abono 2» y no un id. */
  position: number
  onChange: (advance: Advance) => void
  /** Pide eliminar este abono: la confirmación la resuelve el bloque padre. */
  onDelete: (id: string) => void
}

/** Una fila de abonos: fecha, concepto y monto, con el grupo y su botón de eliminar. */
export function TripAdvanceRow({ advance, position, onChange, onDelete }: Props) {
  /** Reemplaza un dato del abono de esta fila y deja los demás como están. */
  const update = (patch: Partial<Advance>) => onChange({ ...advance, ...patch })

  return (
    <fieldset className="grid gap-md-4 rounded-md border border-outline-variant p-md-4">
      <legend className="px-md-1 text-label-large text-on-surface-variant">
        Abono {position}
      </legend>

      <div className="grid grid-cols-1 gap-md-4 sm:grid-cols-2 sm:gap-x-md-3">
        <div className="grid gap-2">
          <label
            htmlFor={`${advance.id}-date`}
            className="text-sm leading-none font-medium"
          >
            Fecha del abono
          </label>
          <InputText
            id={`${advance.id}-date`}
            className="h-12 w-full min-w-0"
            type="date"
            defaultValue={advance.date}
            onChange={(event) => update({ date: event.currentTarget.value })}
          />
        </div>

        <div className="grid gap-2">
          <label
            htmlFor={`${advance.id}-concept`}
            className="text-sm leading-none font-medium"
          >
            Concepto del abono
          </label>
          <InputText
            id={`${advance.id}-concept`}
            className="h-12 w-full min-w-0"
            type="text"
            maxLength={conceptLimit}
            spellCheck={false}
            placeholder="Ej.: peaje y petróleo"
            defaultValue={advance.concept}
            onChange={(event) => update({ concept: event.currentTarget.value })}
          />
        </div>

        <div className="col-span-full grid gap-2">
          <label
            htmlFor={`${advance.id}-amount`}
            className="text-sm leading-none font-medium"
          >
            Monto recibido (CLP)
          </label>
          <InputText
            id={`${advance.id}-amount`}
            className="h-12 w-full min-w-0"
            type="text"
            inputMode="numeric"
            placeholder="Por completar"
            defaultValue={advance.amount === null ? '' : formatDecimal(advance.amount)}
            onChange={(event) => update({ amount: parseDecimal(event.currentTarget.value) })}
          />
        </div>
      </div>

      {/* `type="button"` por la misma razón que el de agregar: dentro del formulario, un botón
          sin tipo envía el flete. */}
      <Button
        type="button"
        text
        severity="danger"
        onClick={() => onDelete(advance.id)}
        className="min-h-12 justify-self-start gap-md-2 text-(--red-700) hover:text-(--red-700)"
      >
        <i aria-hidden="true" className="pi pi-trash text-base" />
        Eliminar abono {position}
      </Button>
    </fieldset>
  )
}
