import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { LoadErrorState } from '../../../components/ui/LoadErrorState'
import { LogoutButton } from '../../auth/ui/LogoutButton'
import { LoadingState } from '../../../components/ui/LoadingSpinner'
import { formatMonthYearLower, isInMonth } from '../../../lib/date'
import { cn } from '../../../lib/utils'
import { useExpensesQuery, useTripsQuery } from '../data/queries'
import { useLoadErrorState } from '../data/useLoadErrorState'
import { useTrashCommands } from '../data/useTrashCommands'
import { balanceOf } from '../domain/tripBalance'
import type { Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'
import { sortTripsNewestFirst, tripListSectionsOf } from '../domain/tripOrder'
import {
  matchesTripFilter,
  tripFilterLabels,
  tripFilters,
  type TripFilter,
} from '../domain/tripStatus'
import { BackButton } from './BackButton'
import { ConfirmDialog } from './ConfirmDialog'
import { FletesSectionTabs } from './FletesSectionTabs'
import { TripRow } from './TripRow'
import { countLabelOf } from './display'

/**
 * Pantalla «Mis fletes»: una tarjeta por flete guardado, leída por el puerto de guardado y
 * separada en dos secciones: «Sin terminar» arriba y «Terminados» al final. Dentro de cada grupo
 * los fletes van de la fecha más reciente a la más antigua, con los sin fecha agrupados al final
 * bajo «Fecha por completar».
 *
 * En móvil muestra cabecera fija con volver, cantidad, pestañas y chips de filtro, tarjetas
 * apiladas y la acción fija «Nuevo flete» al pie. En escritorio el encabezado se alinea con la
 * página, las tarjetas se reparten en dos columnas y la acción principal vive en el encabezado.
 * Los chips filtran por estado derivado del contenido sin alterar el orden de lectura.
 */

/** Subtítulo dinámico de escritorio con el período local en es-CL y los fletes de ese mes. */
const desktopSubtitleOf = (count: number): string =>
  `${countLabelOf(count, 'flete registrado', 'fletes registrados')} en ${formatMonthYearLower()}.`

/** Fletes cuya fecha cae en el mes calendario local actual; los sin fecha no cuentan. */
const tripsInCurrentMonthOf = (trips: readonly Trip[]): number =>
  trips.filter((trip) => isInMonth(trip.date)).length

/** Listas vacías estables para cuando la API aún no entrega datos. */
const noTrips: readonly Trip[] = []
const noExpenses: readonly Expense[] = []

export function TripListScreen() {
  const tripsQuery = useTripsQuery()
  const expensesQuery = useExpensesQuery()
  const loadError = useLoadErrorState([tripsQuery, expensesQuery])
  const trips = tripsQuery.data ?? noTrips
  const expenses = expensesQuery.data ?? noExpenses
  const [filter, setFilter] = useState<TripFilter>('all')
  const { trashTrip } = useTrashCommands()
  const [deletingTripId, setDeletingTripId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  // Los fletes y sus gastos llegan de la API después del primer render; la caché compartida los
  // reutiliza al volver. Un fallo requerido sin datos en caché muestra el aviso con reintento;
  // la cabecera, los filtros y las acciones siguen usables.
  const loading = !loadError.failed && (tripsQuery.isPending || expensesQuery.isPending)

  const sortedTrips = useMemo(() => sortTripsNewestFirst(trips), [trips])
  const filteredTrips = useMemo(
    () => sortedTrips.filter((trip) => matchesTripFilter(trip, filter)),
    [sortedTrips, filter],
  )
  const groupSections = useMemo(() => {
    const groups = tripListSectionsOf(filteredTrips)
    return [
      { key: 'unfinished', title: 'Sin terminar', ...groups.unfinished },
      { key: 'finished', title: 'Terminados', ...groups.finished },
    ] as const
  }, [filteredTrips])
  const currentMonthCount = useMemo(() => tripsInCurrentMonthOf(sortedTrips), [sortedTrips])

  /** Gastos agrupados por flete para no recorrer la lista completa en cada fila. */
  const expensesByTrip = useMemo(() => {
    const byTrip = new Map<string, Expense[]>()
    for (const expense of expenses) {
      if (expense.tripId === null) continue
      const list = byTrip.get(expense.tripId)
      if (list === undefined) byTrip.set(expense.tripId, [expense])
      else list.push(expense)
    }
    return byTrip
  }, [expenses])

  const renderRow = (trip: Trip) => {
    const tripExpenses = expensesByTrip.get(trip.id) ?? noExpenses
    return (
      <TripRow
        key={trip.id}
        trip={trip}
        expenses={tripExpenses}
        balance={balanceOf(trip, tripExpenses)}
        onDelete={() => {
          setDeleteError(null)
          setDeletingTripId(trip.id)
        }}
      />
    )
  }

  const cancelDelete = () => {
    setDeleteError(null)
    setDeletingTripId(null)
  }

  const handleConfirmDelete = async () => {
    if (deletingTripId === null) return
    setDeleteError(null)
    const result = await trashTrip(deletingTripId)
    if (result.ok) {
      setDeleteError(null)
      setDeletingTripId(null)
      return
    }
    setDeleteError(result.error.message)
  }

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
          <div className="flex shrink-0 items-center gap-2">
            {!loading && !loadError.failed && (
              <span className="text-xs font-medium text-gray-500 tabular-nums">
                {countLabelOf(sortedTrips.length)}
              </span>
            )}
            <Link
              to="/fletes/papelera"
              aria-label="Papelera"
              className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-900 transition-colors hover:bg-gray-50"
            >
              <i aria-hidden="true" className="pi pi-trash" />
            </Link>
            <LogoutButton compact />
          </div>
        </div>

        <div className="lg:hidden">
          <FletesSectionTabs />
        </div>

        <div className="hidden items-end justify-between gap-4 lg:flex">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold text-gray-900">Mis fletes</h1>
            {!loading && !loadError.failed && (
              <p className="text-sm text-gray-600">{desktopSubtitleOf(currentMonthCount)}</p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/fletes/papelera"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-gray-900 transition-colors hover:bg-gray-50"
            >
              <i aria-hidden="true" className="pi pi-trash" />
              <span>Papelera</span>
            </Link>
            <Link
              to="/fletes/nuevo"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
            >
              <i aria-hidden="true" className="pi pi-plus" />
              <span>Nuevo flete</span>
            </Link>
          </div>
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
        {loadError.failed ? (
          <LoadErrorState
            title="No pudimos cargar los fletes"
            message={loadError.message}
            retrying={loadError.retrying}
            onRetry={loadError.retry}
          />
        ) : loading ? (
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
          <div className="flex flex-col gap-6 lg:gap-8">
            {groupSections.map(({ key, title, dated: datedTrips, undated: undatedTrips }) => {
              if (datedTrips.length === 0 && undatedTrips.length === 0) return null
              const titleId = `trip-list-${key}-title`
              const undatedTitleId = `trip-list-${key}-undated-title`

              return (
                <section key={key} aria-labelledby={titleId}>
                  <h2 id={titleId} className="text-base font-semibold text-gray-900">
                    {title}
                  </h2>

                  {datedTrips.length > 0 && (
                    <ul className="mt-2 grid gap-3 lg:mt-3 lg:grid-cols-2 lg:gap-4">
                      {datedTrips.map(renderRow)}
                    </ul>
                  )}

                  {undatedTrips.length > 0 && (
                    <div className={datedTrips.length > 0 ? 'mt-4 lg:mt-6' : 'mt-2 lg:mt-3'}>
                      <h3 id={undatedTitleId} className="text-base font-semibold text-gray-900">
                        Fecha por completar
                      </h3>
                      <ul
                        aria-labelledby={undatedTitleId}
                        className="mt-2 grid gap-3 lg:mt-3 lg:grid-cols-2 lg:gap-4"
                      >
                        {undatedTrips.map(renderRow)}
                      </ul>
                    </div>
                  )}
                </section>
              )
            })}
          </div>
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

      <ConfirmDialog
        open={deletingTripId !== null}
        title="¿Eliminar este flete?"
        description="El flete, sus gastos, cargas de combustible y abonos se moverán a la Papelera y se borrarán definitivamente después de 30 días."
        confirmLabel="Sí, eliminar flete"
        errorMessage={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={cancelDelete}
      />
    </section>
  )
}
