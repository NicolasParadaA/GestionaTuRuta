import type { MissingTripField } from '../domain/tripAlerts'

type Props = {
  fields: readonly MissingTripField[]
  warnings?: readonly MissingTripField[]
  className?: string
}

/**
 * Aviso rojo de datos obligatorios faltantes (S6/S15): muestra cada campo con
 * `Falta especificar`. Se usa en tarjetas y en el detalle del editor; no usa `role="alert"`
 * porque es un estado persistente del registro y no un error transitorio de una acción.
 */
export function TripMissingFieldsAlert({ fields, warnings = [], className }: Props) {
  if (fields.length === 0 && warnings.length === 0) return null
  return (
    <div
      aria-label="Datos obligatorios faltantes"
      className={`flex flex-col gap-1 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 ${className ?? ''}`}
    >
      {fields.map((field) => (
        <dl
          key={field.key}
          className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
        >
          <dt className="font-medium">{field.label}</dt>
          <dd className="font-semibold text-red-700">{field.value}</dd>
        </dl>
      ))}
      {warnings.map((warning) => (
        <dl
          key={warning.key}
          className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5"
        >
          <dt className="font-medium">{warning.label}</dt>
          <dd className="font-semibold text-amber-700">{warning.value}</dd>
        </dl>
      ))}
    </div>
  )
}
