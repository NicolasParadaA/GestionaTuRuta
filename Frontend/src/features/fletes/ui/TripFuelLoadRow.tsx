import { Button } from 'primereact/button'
import { InputText } from 'primereact/inputtext'
import { parseDecimal } from '../../../shared/lib/number'
import type { FuelLoad } from '../domain/fuelLoad'
import { formatSavedNumber } from './tripFormModel'

type Props = {
  load: FuelLoad
  /** La posición que el chofer ve en el rótulo del grupo: «Carga 2» y no un id. */
  position: number
  onChange: (load: FuelLoad) => void
  /** Pide eliminar esta carga: la confirmación la resuelve el bloque padre. */
  onDelete: (id: string) => void
  /** Si el editor está en escritorio; lo resuelve la lista una vez para todas las filas. */
  isDesktop: boolean
  readOnly?: boolean
}

/** Una fila de carga de combustible: odómetro, litros y monto, con el grupo y su botón de eliminar. */
export function TripFuelLoadRow({
  load,
  position,
  onChange,
  onDelete,
  isDesktop,
  readOnly = false,
}: Props) {
  /** Reemplaza un dato de esta carga y deja los demás como están. */
  const update = (patch: Partial<FuelLoad>) => onChange({ ...load, ...patch })

  return (
    <fieldset
      aria-label={`Carga ${position}`}
      className="grid gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 lg:gap-2 lg:p-2"
    >

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-gray-600">Carga {position}</span>
        {/* `type="button"` por la misma razón que el de agregar: dentro del formulario, un botón
            sin tipo envía el flete. */}
        <Button
          type="button"
          text
          severity="danger"
          aria-label={`Eliminar carga ${position}`}
          disabled={readOnly}
          onClick={() => onDelete(load.id)}
          className="min-h-12 gap-1 px-2 lg:min-h-8"
        >
          <i aria-hidden="true" className="pi pi-trash text-base" />
          <span className="text-xs">Eliminar carga {position}</span>
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <div className="grid gap-2">
          <label
            htmlFor={`${load.id}-odometer`}
            className="text-xs leading-none font-medium text-gray-900"
          >
            {isDesktop ? 'Odómetro carga' : 'Odómetro carga (km)'}
          </label>
          <InputText
            id={`${load.id}-odometer`}
            className="h-12 w-full min-w-0 lg:min-h-10"
            type="text"
            inputMode="decimal"
            placeholder="Por completar"
            defaultValue={formatSavedNumber(load.odometer)}
            disabled={readOnly}
            onChange={(event) => update({ odometer: parseDecimal(event.currentTarget.value) })}
          />
        </div>

        <div className="grid gap-2">
          <label
            htmlFor={`${load.id}-liters`}
            className="text-xs leading-none font-medium text-gray-900"
          >
            Litros
          </label>
          <InputText
            id={`${load.id}-liters`}
            className="h-12 w-full min-w-0 lg:min-h-10"
            type="text"
            inputMode="decimal"
            placeholder="Por completar"
            defaultValue={formatSavedNumber(load.liters)}
            disabled={readOnly}
            onChange={(event) => update({ liters: parseDecimal(event.currentTarget.value) })}
          />
        </div>

        <div className="col-span-2 grid gap-2 lg:col-span-1">
          <label
            htmlFor={`${load.id}-amount`}
            className="text-xs leading-none font-medium text-gray-900"
          >
            {isDesktop ? 'Monto (CLP)' : 'Monto de combustible (CLP)'}
          </label>
          <InputText
            id={`${load.id}-amount`}
            className="h-12 w-full min-w-0 lg:min-h-10"
            type="text"
            inputMode="numeric"
            placeholder="Por completar"
            defaultValue={formatSavedNumber(load.amount)}
            disabled={readOnly}
            onChange={(event) => update({ amount: parseDecimal(event.currentTarget.value) })}
          />
        </div>
      </div>
    </fieldset>
  )
}
