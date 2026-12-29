import { useState } from 'react'
import { formatMonthYear, localMonthKeyOf } from '../../../shared/lib/date'
import { formatMoney } from '../../../shared/lib/number'
import { cn } from '../../../shared/lib/utils'
import { useLoadErrorState } from '../../../shared/lib/useLoadErrorState'
import { BackButton } from '../../../shared/ui/BackButton'
import { LoadErrorState } from '../../../shared/ui/LoadErrorState'
import { LoadingState } from '../../../shared/ui/LoadingSpinner'
import { useExpensesQuery, useTripsQuery } from '../data/queries'
import { utilityLabels, utilityReportOf } from '../domain/utility'
import { utilityChartOf } from '../domain/utilityChart'
import { countLabelOf } from './display'
import { UtilityPieChart } from './UtilityPieChart'
import { UtilityTripCard } from './UtilityTripCard'

const monthLabelOf = (monthKey: string): string => {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey)
  if (match === null) return ''
  return formatMonthYear(new Date(Number(match[1]), Number(match[2]) - 1, 1))
}

/**
 * Sección «Utilidad» (S13-S15): «Resumen del mes» encabeza la pantalla con el selector de mes
 * integrado y los totales (valor de fletes, arriendo de rampla, comisión, gastos reales y
 * utilidad), seguido por la distribución del valor de fletes en torta y el detalle por flete como
 * información secundaria. También conserva la sección `Sin fecha` fuera de los totales. Todos los
 * importes y gastos de un flete se agrupan por su fecha de entrega; los fletes sin valor del flete
 * quedan pendientes con la alerta roja y fuera de los totales. Las lecturas usan las consultas
 * propias de la API, sin mutar datos ni incluir gastos generales.
 */
export function UtilityScreen() {
  const tripsQuery = useTripsQuery()
  const expensesQuery = useExpensesQuery()
  const loadError = useLoadErrorState([tripsQuery, expensesQuery])
  const trips = tripsQuery.data ?? []
  const expenses = expensesQuery.data ?? []
  const loading = !loadError.failed && (tripsQuery.isPending || expensesQuery.isPending)

  const [month, setMonth] = useState(() => localMonthKeyOf())
  const report = utilityReportOf(trips, expenses, month)
  const monthLabel = monthLabelOf(month)
  const summaryItems = [
    { label: utilityLabels.freightTotal, value: report.summary.freightTotal },
    { label: utilityLabels.ramplaRentTotal, value: report.summary.ramplaRentTotal },
    { label: utilityLabels.commissionTotal, value: report.summary.commissionTotal },
    { label: utilityLabels.realExpensesTotal, value: report.summary.realExpensesTotal },
    { label: utilityLabels.utility, value: report.summary.utilityTotal },
  ] as const

  return (
    <section aria-label={utilityLabels.title}>
      <header className="sticky top-0 z-10 flex flex-col gap-2 border-b border-gray-200 bg-white px-4 py-3 lg:static lg:gap-6 lg:border-0 lg:bg-transparent lg:px-0 lg:py-0">
        <div className="flex items-center justify-between gap-2 lg:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <BackButton
              label="Volver atrás"
              fallback="/"
              className="min-h-12 min-w-12 shrink-0 border border-gray-200 bg-white text-gray-900 hover:bg-gray-50"
            />
            <h1 className="truncate text-xl font-semibold text-gray-900">
              {utilityLabels.title}
            </h1>
          </div>
          {!loading && !loadError.failed && (
            <span className="shrink-0 text-xs font-medium text-gray-500 tabular-nums">
              {countLabelOf(report.trips.length, 'flete', 'fletes')}
            </span>
          )}
        </div>

        <div className="hidden flex-col gap-1 lg:flex">
          <h1 className="text-2xl font-semibold text-gray-900">{utilityLabels.title}</h1>
          <p className="text-sm text-gray-600">
            Resumen mensual por fecha de entrega: valor de fletes, arriendo de rampla, comisión,
            gastos reales y utilidad.
          </p>
        </div>
      </header>

      <div className="flex flex-col gap-4 px-4 pb-8 pt-4 lg:gap-6 lg:px-0 lg:pb-0 lg:pt-6">
        {loading ? (
          <LoadingState label="Cargando utilidad" />
        ) : loadError.failed ? (
          <LoadErrorState
            title="No pudimos cargar la utilidad"
            message={loadError.message}
            retrying={loadError.retrying}
            onRetry={loadError.retry}
          />
        ) : (
          <div className="flex flex-col gap-6">
            <section
              aria-label={utilityLabels.summary}
              className="flex flex-col gap-4 rounded-md border border-gray-200 bg-white p-4 lg:gap-5 lg:p-6"
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-6">
                <div className="flex min-w-0 flex-col gap-1">
                  <h2 className="text-xl font-semibold text-gray-900 lg:text-2xl">
                    Resumen del mes
                  </h2>
                  <p className="text-sm text-gray-600">
                    Totales por fecha de entrega{monthLabel !== '' ? ` · ${monthLabel}` : ''}.
                  </p>
                </div>
                <div className="flex w-full flex-col gap-2 sm:max-w-xs lg:w-56 lg:shrink-0">
                  <label htmlFor="utility-month" className="text-xs font-medium text-gray-900">
                    {utilityLabels.month}
                  </label>
                  <input
                    id="utility-month"
                    type="month"
                    value={month}
                    onChange={(event) => setMonth(event.currentTarget.value)}
                    className="min-h-12 w-full rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-900 focus:border-blue-600 focus:outline-none"
                  />
                </div>
              </div>

              <dl className="grid grid-cols-2 gap-3 border-t border-gray-100 pt-4 sm:grid-cols-3 lg:grid-cols-5 lg:gap-4">
                {summaryItems.map((item) => (
                  <div key={item.label} className="flex min-w-0 flex-col gap-1">
                    <dt className="text-xs font-medium text-gray-600">{item.label}</dt>
                    <dd
                      className={cn(
                        'font-mono text-lg font-semibold tabular-nums lg:text-xl',
                        item.value < 0 ? 'text-red-600' : 'text-gray-900',
                      )}
                    >
                      {formatMoney(item.value)}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs text-gray-600">{utilityLabels.pendingNote}</p>
            </section>

            <UtilityPieChart chart={utilityChartOf(report.summary)} />

            <section aria-label={utilityLabels.detail} className="flex flex-col gap-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-semibold text-gray-900">{utilityLabels.detail}</h2>
                {monthLabel !== '' && (
                  <span className="text-xs font-medium text-gray-500">{monthLabel}</span>
                )}
              </div>

              {report.trips.length === 0 ? (
                <p
                  role="status"
                  className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-600"
                >
                  {utilityLabels.emptyMonth}
                </p>
              ) : (
                <ul aria-label="Fletes del mes" className="flex flex-col gap-3">
                  {report.trips.map((trip) => (
                    <li key={trip.tripId}>
                      <UtilityTripCard trip={trip} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {report.undatedTrips.length > 0 && (
              <section aria-label={utilityLabels.sinFecha} className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <h2 className="text-base font-semibold text-gray-900">
                    {utilityLabels.sinFecha}
                  </h2>
                  <p className="text-xs text-gray-500">{utilityLabels.sinFechaNote}</p>
                </div>
                <ul aria-label="Fletes sin fecha" className="flex flex-col gap-3">
                  {report.undatedTrips.map((trip) => (
                    <li key={trip.tripId}>
                      <UtilityTripCard trip={trip} showDeliveryDate={false} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
