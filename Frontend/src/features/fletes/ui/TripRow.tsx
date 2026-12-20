import { Fragment } from 'react'
import { Link } from 'react-router'
import { formatSavedTime } from '../../../lib/date'
import { formatMoney } from '../../../lib/number'
import { cn } from '../../../lib/utils'
import type { Expense } from '../domain/expense'
import { fuelSummaryOf } from '../domain/fuelEfficiency'
import type { Trip } from '../domain/trip'
import { advanceTotalOf, fuelTotalOf, tripExpenseTotalOf } from '../domain/tripMetrics'
import { tripStatusLabels, tripStatusOf, type TripStatus } from '../domain/tripStatus'
import { TripFinishedIndicator } from './TripFinishedIndicator'
import { TripFuelSummary } from './TripFuelSummary'
import { descriptionPartsOf, linkNameOf, metaOf, routeOf } from './tripRowModel'

const statusBadgeClass: Record<TripStatus, string> = {
  draft: 'bg-gray-200 text-gray-700',
  in_route: 'bg-blue-50 text-blue-700',
  completed: 'bg-gray-100 text-gray-600',
}

/**
 * Una tarjeta de «Mis fletes»: estado derivado del contenido, recorrido, descripción breve y la
 * acción principal de la tarjeta (métricas o borrador) sobre el saldo y el resumen de combustible
 * en un área secundaria compacta, para conservar la funcionalidad previa sin alterar el diseño.
 *
 * La fila sigue siendo un `<li>` y el título del recorrido es el enlace «Abrir flete ...» que
 * lleva al editor. El resumen de combustible es el mismo del editor (`TripFuelSummary`).
 */
export function TripRow({
  trip,
  expenses,
  balance,
}: {
  trip: Trip
  expenses: readonly Expense[]
  balance: number
}) {
  const status = tripStatusOf(trip)
  const route = routeOf(trip)
  const meta = metaOf(trip)
  const descriptionParts = descriptionPartsOf(trip, expenses)
  const fuelSummary = fuelSummaryOf(trip)
  const savedTime = formatSavedTime(trip.updatedAt)
  const editPath = `/fletes/${trip.id}/editar`

  const metrics = [
    {
      label: 'Diésel',
      value: fuelTotalOf(trip.fuelLoads),
      valueClass: 'text-sm font-semibold tabular-nums text-gray-900',
    },
    {
      label: 'Gastos',
      value: tripExpenseTotalOf(trip.id, expenses),
      valueClass: 'text-sm font-semibold tabular-nums text-gray-900',
    },
    {
      label: 'Abonos',
      value: advanceTotalOf(trip.advances),
      valueClass: 'text-sm font-semibold tabular-nums text-blue-700',
    },
  ] as const

  return (
    <li>
      <article className="flex h-full flex-col justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4">
        <div className="flex flex-col gap-2">
          <header className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-xs font-medium text-gray-500 tabular-nums">{meta}</span>
              <h2 className="text-base font-semibold leading-snug text-gray-900">
                <Link
                  to={editPath}
                  aria-label={`Abrir flete ${linkNameOf(trip)}`}
                  className="inline-flex min-h-12 items-center rounded-md wrap-break-word transition-colors hover:text-blue-700"
                >
                  {route}
                </Link>
              </h2>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span
                className={cn(
                  'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
                  statusBadgeClass[status],
                )}
              >
                {tripStatusLabels[status]}
              </span>
              <TripFinishedIndicator finished={trip.finished} />
            </div>
          </header>

          {descriptionParts.length > 0 && (
            <p className="text-sm wrap-break-word text-gray-600 tabular-nums">
              {descriptionParts.map((part, index) => (
                <Fragment key={`${part}-${index}`}>
                  {index > 0 && <span aria-hidden="true"> · </span>}
                  <span>{part}</span>
                </Fragment>
              ))}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 border-t border-gray-200 pt-2">
          {status === 'draft' && !trip.finished ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {savedTime !== '' && (
                <span className="text-xs font-medium text-gray-600">
                  Guardado {savedTime}
                </span>
              )}
              <Link
                to={editPath}
                className="ml-auto inline-flex min-h-12 items-center justify-center rounded-md border border-gray-300 bg-white px-3 text-xs font-medium text-gray-900 transition-colors hover:bg-gray-50"
              >
                Seguir editando
              </Link>
            </div>
          ) : (
            <dl className="grid grid-cols-3 gap-2">
              {metrics.map((metric, index) => (
                <div
                  key={metric.label}
                  className={cn('flex flex-col', index === 2 && 'text-right')}
                >
                  <dt className="text-xs font-medium text-gray-500">{metric.label}</dt>
                  <dd className={metric.valueClass}>{formatMoney(metric.value)}</dd>
                </div>
              ))}
            </dl>
          )}

          {!trip.finished && status !== 'draft' && (
            <div className="flex justify-end">
              <Link
                to={editPath}
                className="inline-flex min-h-12 items-center justify-center rounded-md border border-gray-300 bg-white px-3 text-xs font-medium text-gray-900 transition-colors hover:bg-gray-50"
              >
                Seguir editando
              </Link>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-gray-100 pt-2">
            <dl className="flex items-baseline gap-2">
              <dt className="text-xs font-medium text-gray-500">Saldo</dt>
              <dd
                className={cn(
                  'text-sm font-semibold tabular-nums',
                  balance < 0 ? 'text-red-600' : 'text-gray-900',
                )}
              >
                {formatMoney(balance)}
              </dd>
            </dl>
            <div className="min-w-0">
              <TripFuelSummary summary={fuelSummary} showEfficiency />
            </div>
          </div>
        </div>
      </article>
    </li>
  )
}
