import { Button } from 'primereact/button'
import { InputText } from 'primereact/inputtext'
import { effectiveDateOf, formatShortDate } from '../../../shared/lib/date'
import { formatDecimal, parseDecimal } from '../../../shared/lib/number'
import type { Advance } from '../domain/advance'
import { conceptLimit } from './fieldLimits'

type Props = {
  advance: Advance
  /** La fecha del flete, que es la propuesta para los abonos que no tienen fecha propia. */
  tripDate: string
  /** La posición que el chofer ve en el rótulo del grupo: la del `legend`, «Abono 2» y no un id. */
  position: number
  onChange: (advance: Advance) => void
  /** Pide eliminar este abono: la confirmación la resuelve el bloque padre. */
  onDelete: (id: string) => void
  /** Si el editor está en escritorio; lo resuelve la lista una vez para todas las filas. */
  isDesktop: boolean
  readOnly?: boolean
}

/** Una fila de abonos: fecha de solo lectura, concepto y monto, con el grupo y su eliminar. */
export function TripAdvanceRow({
  advance,
  tripDate,
  position,
  onChange,
  onDelete,
  isDesktop,
  readOnly = false,
}: Props) {
  /** Reemplaza un dato del abono de esta fila y deja los demás como están. */
  const update = (patch: Partial<Advance>) => onChange({ ...advance, ...patch })

  const dateLabel = formatShortDate(effectiveDateOf(advance.date, tripDate))
  const desktopTitle =
    dateLabel === '' ? `Abono ${position}` : `Abono ${position} · ${dateLabel}`

  return (
    <fieldset
      aria-label={`Abono ${position}`}
      className="grid gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 lg:gap-2 lg:p-2"
    >

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-gray-600">
          {isDesktop ? desktopTitle : `Abono ${position}`}
        </span>
        {/* `type="button"` por la misma razón que el de agregar: dentro del formulario, un botón
            sin tipo envía el flete. */}
        <Button
          type="button"
          text
          severity="danger"
          aria-label={`Eliminar abono ${position}`}
          disabled={readOnly}
          onClick={() => onDelete(advance.id)}
          className="min-h-12 gap-1 px-2 lg:min-h-8"
        >
          <i aria-hidden="true" className="pi pi-trash text-base" />
          {!isDesktop && <span className="text-xs">Eliminar abono {position}</span>}
        </Button>
      </div>

      {isDesktop ? (
        <div className="grid gap-2">
          <InputText
            aria-label="Concepto del abono"
            className="min-h-10 w-full min-w-0"
            type="text"
            maxLength={conceptLimit}
            spellCheck={false}
            placeholder="Concepto"
            defaultValue={advance.concept}
            disabled={readOnly}
            onChange={(event) => update({ concept: event.currentTarget.value })}
          />
          <InputText
            aria-label="Monto recibido"
            className="min-h-10 w-full min-w-0"
            type="text"
            inputMode="numeric"
            placeholder="Monto"
            defaultValue={advance.amount === null ? '' : formatDecimal(advance.amount)}
            disabled={readOnly}
            onChange={(event) => update({ amount: parseDecimal(event.currentTarget.value) })}
          />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <label
              htmlFor={`${advance.id}-date`}
              className="text-xs leading-none font-medium text-gray-900"
            >
              Fecha del abono
            </label>
            <InputText
              id={`${advance.id}-date`}
              className="h-12 w-full min-w-0"
              type="text"
              value={dateLabel}
              readOnly
              disabled={readOnly}
            />
          </div>

          <div className="grid gap-2">
            <label
              htmlFor={`${advance.id}-concept`}
              className="text-xs leading-none font-medium text-gray-900"
            >
              Concepto
            </label>
            <InputText
              id={`${advance.id}-concept`}
              aria-label="Concepto del abono"
              className="h-12 w-full min-w-0"
              type="text"
              maxLength={conceptLimit}
              spellCheck={false}
              placeholder="Ej.: peaje y petróleo"
              defaultValue={advance.concept}
              disabled={readOnly}
              onChange={(event) => update({ concept: event.currentTarget.value })}
            />
          </div>

          <div className="col-span-full grid gap-2">
            <label
              htmlFor={`${advance.id}-amount`}
              className="text-xs leading-none font-medium text-gray-900"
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
              disabled={readOnly}
              onChange={(event) => update({ amount: parseDecimal(event.currentTarget.value) })}
            />
          </div>
        </div>
      )}
    </fieldset>
  )
}
