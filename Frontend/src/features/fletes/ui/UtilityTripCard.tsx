import { formatDate } from '../../../shared/lib/date'
import { formatMoney } from '../../../shared/lib/number'
import { cn } from '../../../shared/lib/utils'
import { utilityLabels, type UtilityTrip } from '../domain/utility'
import { TripMissingFieldsAlert } from './TripMissingFieldsAlert'

type Props = {
  trip: UtilityTrip
  /** Si se muestra la fecha de entrega junto a la ruta (se oculta en «Sin fecha»). */
  showDeliveryDate?: boolean
}

const missingFreightFields = [
  {
    key: 'freightValue' as const,
    label: utilityLabels.freightValue,
    value: utilityLabels.missingFreight,
  },
]

/**
 * Desglose de un flete en la sección Utilidad (S13): valor del flete, arriendo de rampla,
 * comisión, gastos reales y utilidad. Un flete pendiente muestra la alerta roja existente con
 * `Falta especificar` y deja los importes derivados en guion sin inventar valores.
 */
export function UtilityTripCard({ trip, showDeliveryDate = true }: Props) {
  const rows = [
    { label: utilityLabels.freightValue, value: trip.freightValue },
    { label: utilityLabels.ramplaRent, value: trip.ramplaRent },
    { label: utilityLabels.commission, value: trip.commission },
    { label: utilityLabels.realExpenses, value: trip.realExpenses },
    { label: utilityLabels.utility, value: trip.utility },
  ] as const
  const dateText = showDeliveryDate ? formatDate(trip.deliveryDate) : ''

  return (
    <article
      aria-label={`Flete ${trip.label}`}
      className="flex flex-col gap-3 rounded-md border border-gray-200 bg-white p-4 lg:p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-900 wrap-break-word">{trip.label}</h3>
        {dateText !== '' && (
          <span className="text-xs font-medium text-gray-500">{dateText}</span>
        )}
      </div>

      {trip.pending && <TripMissingFieldsAlert fields={missingFreightFields} />}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-5">
        {rows.map((row) => (
          <div key={row.label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-xs font-medium text-gray-500">{row.label}</dt>
            <dd
              className={cn(
                'font-mono text-sm font-semibold tabular-nums',
                row.value !== null && row.value < 0 ? 'text-red-600' : 'text-gray-900',
              )}
            >
              {row.value === null ? '—' : formatMoney(row.value)}
            </dd>
          </div>
        ))}
      </dl>
    </article>
  )
}
