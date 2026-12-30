import { Fragment, type MouseEvent } from 'react'
import { Accordion, AccordionTab } from 'primereact/accordion'
import { Link } from 'react-router'
import { formatSavedTime, formatShortDate } from '../../../shared/lib/date'
import { formatMoney } from '../../../shared/lib/number'
import { cn } from '../../../shared/lib/utils'
import type { Expense } from '../domain/expense'
import { isTripLocked } from '../domain/finishedLock'
import { fuelSummaryOf } from '../domain/fuelEfficiency'
import type { Trip } from '../domain/trip'
import { tripRealExpensesOf } from '../domain/freightProfit'
import { advanceTotalOf, fuelTotalOf, tripExpenseTotalOf } from '../domain/tripMetrics'
import { hasDeliveryDate, missingTripFieldsOf, tripWarningsOf } from '../domain/tripAlerts'
import { tripStatusLabels, tripStatusOf } from '../domain/tripStatus'
import { PendingSyncBadge } from './PendingSyncBadge'
import { TripFinishedIndicator } from './TripFinishedIndicator'
import { TripMissingFieldsAlert } from './TripMissingFieldsAlert'
import { TripProfitBreakdown } from './TripProfitBreakdown'
import { TripFuelSummary } from './TripFuelSummary'
import { tripStatusBadgeClass } from './display'
import { descriptionPartsOf, metaOf, routeOf } from './tripRowModel'

const INTERACTIVE_CARD_TARGET =
  'a, button, input, select, textarea, label, summary, [role="button"], [role="link"], [data-pc-section="header"]'

/**
 * Una tarjeta de «Mis fletes»: estado derivado del contenido, recorrido, descripción breve y la
 * acción principal de la tarjeta (métricas o borrador) sobre el saldo y el resumen de combustible
 * en un área secundaria compacta, para conservar la funcionalidad previa sin alterar el diseño.
 *
 * La fila conserva el rol `listitem`; el título es la fecha y la guía, y el recorrido es el
 * enlace «Abrir flete ...» que lleva al editor. El resumen de combustible es el mismo del editor
 * (`TripFuelSummary`).
 *
 * El cuerpo de la card se contrae y despliega con `Accordion` controlado de PrimeReact: parte
 * contraído y el estado expandido lo posee la pantalla. El encabezado con la fecha, la guía, el
 * recorrido y el estado queda siempre visible. Toda la tarjeta (fondo, encabezado y zonas no interactivas)
 * alterna el detalle con clic o toque; los enlaces, botones, campos y el encabezado nativo del
 * Accordion se ignoran para no duplicar el toggle ni interferir con su acción.
 */
export function TripRow({
  trip,
  expenses,
  balance,
  expanded,
  pending,
  onToggle,
  onDelete,
}: {
  trip: Trip
  expenses: readonly Expense[]
  balance: number
  expanded: boolean
  pending: boolean
  onToggle: () => void
  onDelete: () => void
}) {
  const status = tripStatusOf(trip)
  const locked = isTripLocked(trip)
  const route = routeOf(trip)
  const meta = metaOf(trip)
  const descriptionParts = descriptionPartsOf(trip, expenses)
  const fuelSummary = fuelSummaryOf(trip)
  const missingFields = missingTripFieldsOf(trip)
  const warnings = tripWarningsOf(trip)
  const realExpenses = tripRealExpensesOf(trip, expenses)
  const deliveryDate = hasDeliveryDate(trip) ? formatShortDate(trip.deliveryDate) : ''
  const savedTime = formatSavedTime(trip.updatedAt)
  const editPath = `/fletes/${trip.id}/editar`

  const handleCardClick = (event: MouseEvent<HTMLElement>) => {
    if (event.defaultPrevented) return
    const target = event.target
    if (!(target instanceof Element)) return
    if (target.closest(INTERACTIVE_CARD_TARGET) !== null) return
    onToggle()
  }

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
    <div role="listitem">
      <article
        className="flex cursor-pointer flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4"
        onClick={handleCardClick}
      >
        <header className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-base font-semibold leading-snug text-gray-900 tabular-nums wrap-break-word">
              {meta}
            </h2>
            <h3 className="text-sm font-medium text-gray-600">
              <Link
                to={editPath}
                aria-label={`Abrir flete ${route}`}
                className="inline-flex min-h-12 max-w-full items-center rounded-md wrap-anywhere transition-colors hover:text-blue-700"
              >
                {route}
              </Link>
            </h3>
            {pending && <PendingSyncBadge className="mt-1 self-start" />}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span
              className={cn(
                'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
                tripStatusBadgeClass[status],
              )}
            >
              {tripStatusLabels[status]}
            </span>
            <TripFinishedIndicator finished={locked} />
          </div>
        </header>

        <Accordion
          activeIndex={expanded ? 0 : null}
          onTabChange={(event) => {
            const nextExpanded = event.index === 0
            if (nextExpanded !== expanded) onToggle()
          }}
          className="flex flex-col"
        >
          <AccordionTab
            header={
              <span className="text-xs font-medium text-gray-600">Detalles del flete</span>
            }
            pt={{
              root: { className: 'mb-0' },
              header: { className: 'border-t border-gray-100' },
              headerAction: {
                className:
                  'min-h-12 rounded-none border-0 bg-transparent px-0 py-2 text-gray-600 hover:bg-transparent',
              },
              toggleableContent: { className: 'border-0 bg-transparent' },
              content: { className: 'border-0 bg-transparent p-0' },
            }}
          >
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-2">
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

                {deliveryDate !== '' && (
                  <p className="text-xs font-medium text-gray-600 tabular-nums">
                    <span>Fecha de entrega</span>
                    <span aria-hidden="true">: </span>
                    <span>{deliveryDate}</span>
                  </p>
                )}

                {(missingFields.length > 0 || warnings.length > 0) && (
                  <TripMissingFieldsAlert fields={missingFields} warnings={warnings} />
                )}

                <TripProfitBreakdown freightValue={trip.freightValue} realExpenses={realExpenses} />
              </div>

              <div className="flex flex-col gap-2 border-t border-gray-200 pt-2">
                {status === 'draft' && !locked ? (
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

                {!locked && status !== 'draft' && (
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

                <div className="flex justify-end border-t border-gray-100 pt-2">
                  <button
                    type="button"
                    onClick={onDelete}
                    className="inline-flex min-h-12 items-center justify-center rounded-md border border-red-200 bg-white px-3 text-xs font-medium text-red-700 transition-colors hover:bg-red-50"
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            </div>
          </AccordionTab>
        </Accordion>
      </article>
    </div>
  )
}
