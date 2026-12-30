import { useState } from 'react'
import { Button } from 'primereact/button'
import { InputText } from 'primereact/inputtext'
import { formatLitersInput, parseDecimal } from '../../../shared/lib/number'
import {
  FUEL_GUIDE_MAX_LENGTH,
  fuelLoadHasMissingData,
  fuelPaymentMethodLabels,
  fuelPaymentMethodPlaceholder,
  fuelPaymentMethods,
  missingFuelDataWarning,
  normalizeFuelPaymentMethod,
  readLitersInput,
  type FuelLoad,
} from '../domain/fuelLoad'
import { GroupedIntegerInput } from './GroupedIntegerInput'
import { PendingSyncBadge } from './PendingSyncBadge'
import { formatSavedNumber } from './tripFormModel'

const INVALID_LITERS_MESSAGE =
  'Escribe los litros como un número, por ejemplo 325,25.'
const NEGATIVE_LITERS_MESSAGE = 'Los litros no pueden ser negativos.'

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
  /** Error de validación de los litros de esta carga, o `null` si son válidos. */
  litersError?: string | null
  /** Avisa al formulario si los litros escritos son válidos para poder bloquear el guardado. */
  onLitersErrorChange?: (id: string, message: string | null) => void
  /** Error de validación de la fecha de carga de esta fila, o `null` si es válida. */
  fuelDateError?: string | null
  /** Error de validación del número de guía de esta fila, o `null` si es válido. */
  fuelGuideError?: string | null
  /** Si la carga tiene cambios locales pendientes de sincronizar. */
  pending?: boolean
}

/** Una fila de carga de combustible: odómetro, litros, monto, fecha, guía y método. */
export function TripFuelLoadRow({
  load,
  position,
  onChange,
  onDelete,
  isDesktop,
  readOnly = false,
  litersError = null,
  onLitersErrorChange,
  fuelDateError = null,
  fuelGuideError = null,
  pending = false,
}: Props) {
  /**
   * El texto tal como se está escribiendo. Se separa del número guardado para no perder lo
   * tecleado cuando aún no es un número válido y para no redondear el valor crudo al mostrarlo.
   */
  const [litersText, setLitersText] = useState(() =>
    load.liters === null ? '' : formatLitersInput(load.liters),
  )

  /**
   * Borrador del odómetro tal como se escribe, separado del número guardado para conservar
   * texto inválido o decimal. El texto visible solo usa el borrador mientras su lectura coincide
   * con el valor guardado; si la carga cambia desde afuera se vuelve a mostrar el valor guardado.
   */
  const [odometerDraft, setOdometerDraft] = useState<{
    text: string
    parsed: number | null
  } | null>(null)
  const odometerText =
    odometerDraft !== null && odometerDraft.parsed === load.odometer
      ? odometerDraft.text
      : formatSavedNumber(load.odometer)

  /** Reemplaza un dato de esta carga y deja los demás como están. */
  const update = (patch: Partial<FuelLoad>) => onChange({ ...load, ...patch })

  /** Agrupa el odómetro mientras se escribe y guarda su lectura numérica cruda. */
  const updateOdometer = (value: string) => {
    const parsed = parseDecimal(value)
    setOdometerDraft({ text: value, parsed })
    update({ odometer: parsed })
  }

  /** Lee los litros, conserva el valor anterior si el texto no sirve y reporta el error. */
  const updateLiters = (raw: string) => {
    setLitersText(raw)
    const reading = readLitersInput(raw)

    if (reading.status === 'empty') {
      update({ liters: null })
      onLitersErrorChange?.(load.id, null)
      return
    }

    if (reading.status === 'valid') {
      update({ liters: reading.liters })
      onLitersErrorChange?.(load.id, null)
      return
    }

    onLitersErrorChange?.(
      load.id,
      reading.status === 'negative' ? NEGATIVE_LITERS_MESSAGE : INVALID_LITERS_MESSAGE,
    )
  }

  return (
    <fieldset
      aria-label={`Carga ${position}`}
      className="grid gap-3 rounded-lg border border-gray-200 bg-gray-50 p-3 lg:gap-2 lg:p-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-gray-600">Carga {position}</span>
          {pending && <PendingSyncBadge />}
        </div>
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

      <div className="grid grid-cols-2 items-start gap-3 lg:grid-cols-3">
        <div className="grid gap-2">
          <label
            htmlFor={`${load.id}-odometer`}
            className="text-xs leading-none font-medium text-gray-900"
          >
            {isDesktop ? 'Odómetro carga' : 'Odómetro carga (km)'}
          </label>
          <GroupedIntegerInput
            id={`${load.id}-odometer`}
            className="h-12 w-full min-w-0 lg:min-h-10"
            placeholder="Por completar"
            value={odometerText}
            disabled={readOnly}
            onValueChange={updateOdometer}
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
            value={litersText}
            disabled={readOnly}
            aria-invalid={litersError !== null ? true : undefined}
            aria-describedby={
              litersError !== null ? `${load.id}-liters-error` : undefined
            }
            onChange={(event) => updateLiters(event.currentTarget.value)}
          />
          {litersError !== null && (
            <p
              id={`${load.id}-liters-error`}
              role="alert"
              className="text-xs font-medium text-red-600"
            >
              {litersError}
            </p>
          )}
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

        <div className="grid gap-2">
          <label
            htmlFor={`${load.id}-fuel-date`}
            className="text-xs leading-none font-medium text-gray-900"
          >
            Fecha de carga
          </label>
          <InputText
            id={`${load.id}-fuel-date`}
            className="h-12 w-full min-w-0 lg:min-h-10"
            type="date"
            value={load.fuelDate}
            required
            disabled={readOnly}
            aria-invalid={fuelDateError !== null ? true : undefined}
            aria-describedby={
              fuelDateError !== null ? `${load.id}-fuel-date-error` : undefined
            }
            onChange={(event) => update({ fuelDate: event.currentTarget.value })}
          />
          {fuelDateError !== null && (
            <p
              id={`${load.id}-fuel-date-error`}
              role="alert"
              className="text-xs font-medium text-red-600"
            >
              {fuelDateError}
            </p>
          )}
        </div>

        <div className="grid gap-2">
          <label
            htmlFor={`${load.id}-fuel-guide`}
            className="text-xs leading-none font-medium text-gray-900"
          >
            Número de guía
          </label>
          <InputText
            id={`${load.id}-fuel-guide`}
            className="h-12 w-full min-w-0 lg:min-h-10"
            type="text"
            maxLength={FUEL_GUIDE_MAX_LENGTH}
            spellCheck={false}
            placeholder="Por completar"
            value={load.fuelGuide}
            required
            disabled={readOnly}
            aria-invalid={fuelGuideError !== null ? true : undefined}
            aria-describedby={
              fuelGuideError !== null ? `${load.id}-fuel-guide-error` : undefined
            }
            onChange={(event) => update({ fuelGuide: event.currentTarget.value })}
          />
          {fuelGuideError !== null && (
            <p
              id={`${load.id}-fuel-guide-error`}
              role="alert"
              className="text-xs font-medium text-red-600"
            >
              {fuelGuideError}
            </p>
          )}
        </div>

        <div className="col-span-2 grid gap-2 lg:col-span-1">
          <label
            htmlFor={`${load.id}-payment-method`}
            className="text-xs leading-none font-medium text-gray-900"
          >
            Método de pago
          </label>
          <select
            id={`${load.id}-payment-method`}
            className={`h-12 w-full min-w-0 rounded-md border bg-white px-3 text-base text-gray-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-10 ${
              load.paymentMethod === null ? 'border-red-300' : 'border-gray-300'
            }`}
            value={load.paymentMethod ?? ''}
            disabled={readOnly}
            aria-invalid={load.paymentMethod === null ? true : undefined}
            onChange={(event) =>
              update({ paymentMethod: normalizeFuelPaymentMethod(event.currentTarget.value) })
            }
          >
            <option value="" disabled>
              {fuelPaymentMethodPlaceholder}
            </option>
            {fuelPaymentMethods.map((method) => (
              <option key={method} value={method}>
                {fuelPaymentMethodLabels[method]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {fuelLoadHasMissingData(load) && (
        <p className="text-xs font-medium text-amber-700">{missingFuelDataWarning}</p>
      )}
    </fieldset>
  )
}
