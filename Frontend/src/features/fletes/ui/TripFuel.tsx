import { useId, useState } from 'react'
import { Button } from 'primereact/button'
import { formatLiters } from '../../../shared/lib/number'
import { fuelSummaryOf } from '../domain/fuelEfficiency'
import type { FuelLoad } from '../domain/fuelLoad'
import { fuelLitersOf } from '../domain/tripMetrics'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { newFuelLoad } from './formDrafts'
import type { FuelLoadFieldErrors } from './fuelValidation'
import { GroupedIntegerInput } from './GroupedIntegerInput'
import { TripFuelLoadRow } from './TripFuelLoadRow'
import { TripFuelSummary } from './TripFuelSummary'
import { useIsDesktop } from './tripFormLayout'
import { formatSavedNumber } from './tripFormModel'

type SavedOdometerInputProps = {
  savedValue: number | null
  id: string
  className: string
  name: string
  placeholder: string
  disabled?: boolean
}

/**
 * Odómetro guardado como texto controlado. El formulario lo remonta con `key` cuando cambia el
 * valor guardado, así el texto se reinicia al cargar, guardar o reabrir sin perder lo tecleado
 * mientras se navega entre pasos.
 */
function SavedOdometerInput({ savedValue, ...props }: SavedOdometerInputProps) {
  const [value, setValue] = useState(() => formatSavedNumber(savedValue))
  return <GroupedIntegerInput {...props} value={value} onValueChange={setValue} />
}

type Props = {
  savedStartOdometer: number | null
  savedEndOdometer: number | null
  fuelLoads: readonly FuelLoad[]
  onChange: (fuelLoads: FuelLoad[]) => void
  /** Un flete terminado bloquea odómetros, cargas y botones de alta/baja. */
  readOnly?: boolean
  /** Errores de litros por carga; el editor bloquea el guardado mientras existan. */
  litersErrors: Readonly<Record<string, string>>
  /** Registra o limpia el error de litros de una carga. */
  onLitersErrorChange: (id: string, message: string | null) => void
  /** Errores de fecha de carga y número de guía por fila, derivados de las reglas del dominio. */
  fuelErrors?: Readonly<Record<string, FuelLoadFieldErrors>>
  /** Ids de cargas con cambios locales pendientes de sincronizar. */
  pendingLoadIds?: ReadonlySet<string>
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
  readOnly = false,
  litersErrors,
  onLitersErrorChange,
  fuelErrors = {},
  pendingLoadIds,
}: Props) {
  const isDesktop = useIsDesktop()
  const totalLitersLabelId = useId()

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
    if (deletingId !== null) onLitersErrorChange(deletingId, null)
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-x-3">
        <div className="grid gap-2">
          <label
            htmlFor="startOdometer"
            className="text-sm leading-none font-medium text-gray-900"
          >
            Odómetro inicial (km)
          </label>
          <SavedOdometerInput
            key={`start-${savedStartOdometer ?? 'empty'}`}
            savedValue={savedStartOdometer}
            id="startOdometer"
            className="h-12 w-full min-w-0"
            name="startOdometer"
            placeholder="Por completar"
            disabled={readOnly}
          />
        </div>

        <div className="grid gap-2">
          <label htmlFor="endOdometer" className="text-sm leading-none font-medium text-gray-900">
            Odómetro final (km)
          </label>
          <SavedOdometerInput
            key={`end-${savedEndOdometer ?? 'empty'}`}
            savedValue={savedEndOdometer}
            id="endOdometer"
            className="h-12 w-full min-w-0"
            name="endOdometer"
            placeholder="Por completar"
            disabled={readOnly}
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
          isDesktop={isDesktop}
          readOnly={readOnly}
          litersError={litersErrors[load.id] ?? null}
          onLitersErrorChange={onLitersErrorChange}
          fuelDateError={fuelErrors[load.id]?.fuelDate ?? null}
          fuelGuideError={fuelErrors[load.id]?.fuelGuide ?? null}
          pending={pendingLoadIds?.has(load.id) ?? false}
        />
      ))}

      <div className="flex items-baseline justify-between gap-3 border-t border-gray-200 pt-2">
        <span id={totalLitersLabelId} className="text-xs font-medium text-gray-500">
          Total de litros
        </span>
        <output
          aria-labelledby={totalLitersLabelId}
          className="font-mono text-sm font-medium tabular-nums text-gray-900"
        >
          {formatLiters(fuelLitersOf(fuelLoads))}
        </output>
      </div>

      <TripFuelSummary summary={fuelSummary} showEfficiency />

      {/* `type="button"` no es opcional: dentro del formulario, sin tipo, agregaría la carga y
          guardaría el flete en el mismo clic. */}
      <Button
        type="button"
        outlined
        disabled={readOnly}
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
