import { Button } from 'primereact/button'
import { InputText } from 'primereact/inputtext'
import { parseDecimal } from '../../../lib/number'
import type { FuelLoad } from '../domain/fuelLoad'
import { formatSavedNumber } from './tripFormModel'

type Props = {
  load: FuelLoad
  /** La posición que el chofer ve en el rótulo del grupo: «Carga 2» y no un id. */
  position: number
  onChange: (load: FuelLoad) => void
  /** Pide eliminar esta carga: la confirmación la resuelve el bloque padre. */
  onDelete: (id: string) => void
}

/** Una fila de carga de combustible: odómetro, litros y monto, con el grupo y su botón de eliminar. */
export function TripFuelLoadRow({ load, position, onChange, onDelete }: Props) {
  /** Reemplaza un dato de esta carga y deja los demás como están. */
  const update = (patch: Partial<FuelLoad>) => onChange({ ...load, ...patch })

  return (
    <fieldset className="grid gap-4 rounded-lg border border-gray-200 bg-gray-50 p-4">
      <legend className="px-1 text-sm font-medium text-gray-600">Carga {position}</legend>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-x-3">
        <div className="grid gap-2">
          <label
            htmlFor={`${load.id}-odometer`}
            className="text-sm leading-none font-medium text-gray-900"
          >
            Odómetro de la carga (km)
          </label>
          <InputText
            id={`${load.id}-odometer`}
            className="h-12 w-full min-w-0"
            type="text"
            inputMode="decimal"
            placeholder="Por completar"
            defaultValue={formatSavedNumber(load.odometer)}
            onChange={(event) => update({ odometer: parseDecimal(event.currentTarget.value) })}
          />
        </div>

        <div className="grid gap-2">
          <label
            htmlFor={`${load.id}-liters`}
            className="text-sm leading-none font-medium text-gray-900"
          >
            Litros
          </label>
          <InputText
            id={`${load.id}-liters`}
            className="h-12 w-full min-w-0"
            type="text"
            inputMode="decimal"
            placeholder="Por completar"
            defaultValue={formatSavedNumber(load.liters)}
            onChange={(event) => update({ liters: parseDecimal(event.currentTarget.value) })}
          />
        </div>

        <div className="col-span-full grid gap-2">
          <label
            htmlFor={`${load.id}-amount`}
            className="text-sm leading-none font-medium text-gray-900"
          >
            Monto de combustible (CLP)
          </label>
          <InputText
            id={`${load.id}-amount`}
            className="h-12 w-full min-w-0"
            type="text"
            inputMode="numeric"
            placeholder="Por completar"
            defaultValue={formatSavedNumber(load.amount)}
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
        onClick={() => onDelete(load.id)}
        className="min-h-12 justify-self-start gap-2"
      >
        <i aria-hidden="true" className="pi pi-trash text-base" />
        Eliminar carga {position}
      </Button>
    </fieldset>
  )
}
