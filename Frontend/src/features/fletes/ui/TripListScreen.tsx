import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { LoadingState } from '../../../components/ui/LoadingSpinner'
import { formatMonthYearLower, isInMonth } from '../../../lib/date'
import { cn } from '../../../lib/utils'
import { listExpensesFromApi } from '../data/apiExpenseRepository'
import { listTripsFromApi } from '../data/apiTripRepository'
import type { Expense } from '../domain/expense'
import { balanceOf } from '../domain/tripBalance'
import type { Trip } from '../domain/trip'
import { sortTripsNewestFirst } from '../domain/tripOrder'
import {
  matchesTripFilter,
  tripFilterLabels,
  tripFilters,
  type TripFilter,
} from '../domain/tripStatus'
import { BackButton } from './BackButton'
import { FletesSectionTabs } from './FletesSectionTabs'
import { TripRow } from './TripRow'

/**
 * Pantalla «Mis fletes»: una tarjeta por flete guardado, leída por el puerto de guardado y
 * ordenada de la fecha más reciente a la más antigua, con los fletes sin fecha agrupados al final
 * bajo «Fecha por completar».
 *
 * En móvil muestra cabecera fija con volver, cantidad, pestañas y chips de filtro, tarjetas
 * apiladas y la acción fija «Nuevo flete» al pie. En escritorio el encabezado se alinea con la
 * página, las tarjetas se reparten en dos columnas y la acción principal vive en el encabezado.
 * Los chips filtran por estado derivado del contenido sin alterar el orden de lectura.
 */

/** Posición del primer flete sin fecha en la lista ya ordenada, o el final si todos la tienen. */
const undatedStartOf = (trips: readonly Trip[]): number => {
  const index = trips.findIndex((trip) => trip.date === '')
  return index === -1 ? trips.length : index
}

/** Cantidad visible de la cabecera móvil: `N registros` con singular/plural. */
const countLabelOf = (count: number): string =>
  `${count} ${count === 1 ? 'registro' : 'registros'}`

/** Subtítulo dinámico de escritorio con el período local en es-CL y los fletes de ese mes. */
const desktopSubtitleOf = (count: number): string => {
  const noun = count === 1 ? 'flete registrado' : 'fletes registrados'
  return `${count} ${noun} en ${formatMonthYearLower()}.`
}

/** Fletes cuya fecha cae en el mes calendario local actual; los sin fecha no cuentan. */
const tripsInCurrentMonthOf = (trips: readonly Trip[]): number =>
  trips.filter((trip) => isInMonth(trip.date)).length

export function TripListScreen() {
  const [trips, setTrips] = useState<Trip[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<TripFilter>('all')

  // Los fletes y sus gastos llegan de la API después del primer render; la bandera `active`
  // descarta la respuesta que llegue cuando la pantalla ya se desmontó. Un fallo de red deja la
  // lista vacía y termina la carga: la pantalla sigue usable.
  useEffect(() => {
    let active = true

    Promise.allSettled([listTripsFromApi(), listExpensesFromApi()])
      .then(([tripsResult, expensesResult]) => {
        if (!active) return
        if (tripsResult.status === 'fulfilled') setTrips(tripsResult.value)
        if (expensesResult.status === 'fulfilled') setExpenses(expensesResult.value)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const sortedTrips = sortTripsNewestFirst(trips)

  const filteredTrips = sortedTrips.filter((trip) => matchesTripFilter(trip, filter))
  const undatedStart = undatedStartOf(filteredTrips)
  const datedTrips = filteredTrips.slice(0, undatedStart)
  const undatedTrips = filteredTrips.slice(undatedStart)

  const renderRow = (trip: Trip) => (
    <TripRow key={trip.id} trip={trip} expenses={expenses} balance={balanceOf(trip, expenses)} />
  )

  const currentMonthCount = tripsInCurrentMonthOf(sortedTrips)

  return (
    <section aria-labelledby="trip-list-title">
      <header className="sticky top-0 z-10 flex flex-col gap-2 border-b border-gray-200 bg-white px-4 py-3 lg:static lg:gap-6 lg:border-0 lg:bg-transparent lg:px-0 lg:py-0">
        <div className="flex items-center justify-between gap-2 lg:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <BackButton
              label="Volver atrás"
              fallback="/"
              className="min-h-12 min-w-12 shrink-0 border border-gray-200 bg-white text-gray-900 hover:bg-gray-50"
            />
            <h1 id="trip-list-title" className="truncate text-xl font-semibold text-gray-900">
              Mis fletes
            </h1>
          </div>
          {!loading && (
            <span className="shrink-0 text-xs font-medium text-gray-500 tabular-nums">
              {countLabelOf(sortedTrips.length)}
            </span>
          )}
        </div>

        <FletesSectionTabs className="lg:hidden" />

        <div className="hidden items-end justify-between gap-4 lg:flex">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold text-gray-900">Mis fletes</h1>
            {!loading && (
              <p className="text-sm text-gray-600">{desktopSubtitleOf(currentMonthCount)}</p>
            )}
          </div>
          <Link
            to="/fletes/nuevo"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
          >
            <i aria-hidden="true" className="pi pi-plus" />
            <span>Nuevo flete</span>
          </Link>
        </div>

        <div role="group" aria-label="Filtrar fletes" className="flex items-center gap-2 overflow-x-auto">
          {tripFilters.map((value) => {
            const selected = filter === value
            return (
              <button
                key={value}
                type="button"
                aria-pressed={selected}
                onClick={() => setFilter(value)}
                className={cn(
                  'inline-flex min-h-12 shrink-0 items-center justify-center rounded-full px-3 text-xs font-medium transition-colors',
                  selected
                    ? 'bg-blue-600 text-white'
                    : 'border border-gray-300 bg-white text-gray-600 hover:bg-gray-50',
                )}
              >
                {tripFilterLabels[value]}
              </button>
            )
          })}
        </div>
      </header>

      <div className="px-4 pb-24 pt-4 lg:px-0 lg:pb-0 lg:pt-6">
        {loading ? (
          <LoadingState label="Cargando fletes" />
        ) : sortedTrips.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-600">
            No hay fletes registrados
          </p>
        ) : filteredTrips.length === 0 ? (
          <p
            role="status"
            className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-600"
          >
            No hay fletes que coincidan con este filtro.
          </p>
        ) : (
          <>
            {datedTrips.length > 0 && (
              <ul className="grid gap-3 lg:grid-cols-2 lg:gap-4">{datedTrips.map(renderRow)}</ul>
            )}

            {undatedTrips.length > 0 && (
              <div className={datedTrips.length > 0 ? 'mt-4 lg:mt-6' : ''}>
                <h2 id="trip-list-undated-title" className="text-base font-semibold text-gray-900">
                  Fecha por completar
                </h2>
                <ul
                  aria-labelledby="trip-list-undated-title"
                  className="mt-2 grid gap-3 lg:mt-3 lg:grid-cols-2 lg:gap-4"
                >
                  {undatedTrips.map(renderRow)}
                </ul>
              </div>
            )}
          </>
        )}
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white px-4 py-3 lg:hidden">
        <Link
          to="/fletes/nuevo"
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
        >
          <i aria-hidden="true" className="pi pi-plus" />
          <span>Nuevo flete</span>
        </Link>
      </footer>
    </section>
  )
}
