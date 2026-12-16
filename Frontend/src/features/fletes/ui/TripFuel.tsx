import { useState } from 'react'
import { Button } from 'primereact/button'
import { InputText } from 'primereact/inputtext'
import { fuelSummaryOf } from '../domain/fuelEfficiency'
import type { FuelLoad } from '../domain/fuelLoad'
import { ConfirmDialog } from './ConfirmDialog'
import { newFuelLoad } from './formDrafts'
import { TripFuelLoadRow } from './TripFuelLoadRow'
import { TripFuelSummary } from './TripFuelSummary'
import { formatSavedNumber } from './tripFormModel'

type Props = {
  savedStartOdometer: number | null
  savedEndOdometer: number | null
  fuelLoads: readonly FuelLoad[]
  onChange: (fuelLoads: FuelLoad[]) => void
}

/**
 * El bloque «Combustible»: odómetros del viaje y las cargas anotadas dentro de él.
 *
 * Eliminar una carga pide confirmación con el mismo `ConfirmDialog` de abonos y gastos: la carga
 * solo sale de la lista cuando se confirma, y cancelar no toca nada.
 */
export function TripFuel({
  savedStartOdometer,
  savedEndOdometer,
  fuelLoads,
  onChange,
}: Props) {
  /** Reemplaza la carga que tiene esa identidad y deja las demás como están. */
  const replaceRow = (replaced: FuelLoad) => {
    onChange(fuelLoads.map((load) => (load.id === replaced.id ? replaced : load)))
  }

  /** La carga cuya eliminación está a la espera de confirmación; `null` cuando no hay ninguna. */
  const [deletingId, setDeletingId] = useState<string | null>(null)

  /** La posición que el chofer ve en el rótulo del grupo: «Carga 2» y no un id. */
  const deletingPosition = fuelLoads.findIndex((load) => load.id === deletingId) + 1

  /** Confirmación aceptada: sale de la lista esa carga y solo esa. */
  const confirmDelete = () => {
    onChange(fuelLoads.filter((load) => load.id !== deletingId))
    setDeletingId(null)
  }

  const fuelSummary = fuelSummaryOf({
    startOdometer: savedStartOdometer,
    endOdometer: savedEndOdometer,
    fuelLoads,
  })

  return (
    <div className="grid gap-3">
      <h2 className="text-base font-semibold text-gray-900">Combustible</h2>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-x-3">
        <div className="grid gap-2">
          <label
            htmlFor="startOdometer"
            className="text-sm leading-none font-medium text-gray-900"
          >
            Odómetro inicial (km)
          </label>
          <InputText
            id="startOdometer"
            className="h-12 w-full min-w-0"
            name="startOdometer"
            type="text"
            inputMode="decimal"
            placeholder="Por completar"
            defaultValue={formatSavedNumber(savedStartOdometer)}
          />
        </div>

        <div className="grid gap-2">
          <label htmlFor="endOdometer" className="text-sm leading-none font-medium text-gray-900">
            Odómetro final (km)
          </label>
          <InputText
            id="endOdometer"
            className="h-12 w-full min-w-0"
            name="endOdometer"
            type="text"
            inputMode="decimal"
            placeholder="Por completar"
            defaultValue={formatSavedNumber(savedEndOdometer)}
          />
        </div>
      </div>

      {fuelLoads.map((load, index) => (
        <TripFuelLoadRow
          key={load.id}
          load={load}
          position={index + 1}
          onChange={replaceRow}
          onDelete={setDeletingId}
        />
      ))}

      <TripFuelSummary summary={fuelSummary} showEfficiency />

      {/* `type="button"` no es opcional: dentro del formulario, sin tipo, agregaría la carga y
          guardaría el flete en el mismo clic. */}
      <Button
        type="button"
        outlined
        onClick={() => onChange([...fuelLoads, newFuelLoad()])}
        className="min-h-12 w-full gap-2"
      >
        <i aria-hidden="true" className="pi pi-plus-circle text-xl" />
        Agregar otra carga
      </Button>

      <ConfirmDialog
        open={deletingId !== null}
        title={`¿Eliminar Carga ${deletingPosition}?`}
        description="Se quita solo de este flete. Las demás cargas y los datos del viaje quedan como están."
        confirmLabel="Sí, eliminar carga"
        onConfirm={confirmDelete}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  )
}
