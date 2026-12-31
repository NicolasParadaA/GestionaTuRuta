import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { LoadErrorState } from '../../../shared/ui/LoadErrorState'
import { LoadingState } from '../../../shared/ui/LoadingSpinner'
import { formatMonthYearLower, isInMonth } from '../../../shared/lib/date'
import { cn } from '../../../shared/lib/utils'
import { useExpensesQuery, useTripsQuery } from '../data/queries'
import { usePendingCountsByEntity } from '../data/offlinePending'
import { expensePendingKey, tripPendingKey } from '../data/offlineService'
import { useLoadErrorState } from '../../../shared/lib/useLoadErrorState'
import { useTrashCommands } from '../data/useTrashCommands'
import { balanceOf } from '../domain/tripBalance'
import type { Expense } from '../domain/expense'
import type { Trip } from '../domain/trip'
import { sortTripsNewestFirst, tripListSectionsOf } from '../domain/tripOrder'
import {
  tripListPageClamped,
  tripListPageOf,
} from '../domain/tripListPagination'
import {
  matchesTripFilter,
  tripFilterEmptyMessageOf,
  tripFilterLabels,
  tripFilters,
  type TripFilter,
} from '../domain/tripStatus'
import { BackButton } from '../../../shared/ui/BackButton'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { TripRow } from './TripRow'
import { TripListSection } from './TripListSection'
import { countLabelOf } from './display'

/**
 * Lista de fletes separada en dos pantallas: «Mis fletes» muestra solo los pendientes «Sin
 * terminar» y «Fletes terminados» aloja los que tienen `finished`. Ambas conservan las mismas
 * tarjetas, orden por fecha, paginación de a 4, acordeones y acciones masivas. La pantalla
 * principal ofrece el acceso «Ver fletes terminados» y sus chips filtran borrador y en ruta;
 * el filtro Completados ya no existe porque los terminados viven en su propia ruta.
 *
 * Dentro de cada pantalla los fletes van de la fecha más reciente a la más antigua, con los sin
 * fecha agrupados al final bajo «Fecha por completar». Todas las tarjetas parten contraídas; el
 * estado expandido es local de la pantalla y un único botón superior de dos fases despliega o
 * contrae los fletes del filtro actual. Su rótulo refleja las tarjetas visibles de la página
 * actual: muestra «Contraer todo» cuando todas ellas están desplegadas, incluidas las abiertas
 * manualmente.
 */

type TripListScope = 'unfinished' | 'finished'

/** Clave de sesión de la última página visitada en cada pantalla de fletes. */
const pageStorageKeyOf = (scope: TripListScope): string =>
  `gestiona-tu-ruta:fletes:pagina:${scope}`

/** Lee la página recordada de la pantalla; sin almacenamiento disponible empieza en la primera. */
const rememberedPageOf = (scope: TripListScope): number => {
  try {
    const raw = window.sessionStorage.getItem(pageStorageKeyOf(scope))
    if (raw === null) return 0
    const page = Number(raw)
    return Number.isInteger(page) && page >= 0 ? page : 0
  } catch {
    return 0
  }
}

const rememberPageOf = (scope: TripListScope, page: number): void => {
  try {
    window.sessionStorage.setItem(pageStorageKeyOf(scope), String(page))
  } catch {
    // Si el navegador bloquea el almacenamiento, la lista sigue funcionando sin recordar la página.
  }
}

/** Subtítulo dinámico de escritorio con el período local en es-CL y los fletes de ese mes. */
const desktopSubtitleOf = (count: number): string =>
  `${countLabelOf(count, 'flete registrado', 'fletes registrados')} en ${formatMonthYearLower()}.`

/** Fletes cuya fecha cae en el mes calendario local actual; los sin fecha no cuentan. */
const tripsInCurrentMonthOf = (trips: readonly Trip[]): number =>
  trips.filter((trip) => isInMonth(trip.date)).length

/** Listas vacías estables para cuando la API aún no entrega datos. */
const noTrips: readonly Trip[] = []
const noExpenses: readonly Expense[] = []

export function TripListScreen({ scope = 'unfinished' }: { scope?: TripListScope } = {}) {
  const tripsQuery = useTripsQuery()
  const expensesQuery = useExpensesQuery()
  const loadError = useLoadErrorState([tripsQuery, expensesQuery])
  const trips = tripsQuery.data ?? noTrips
  const expenses = expensesQuery.data ?? noExpenses
  const pendingCounts = usePendingCountsByEntity()
  const [filter, setFilter] = useState<TripFilter>('all')
  // El detalle expandido vive solo en esta pantalla: parte contraído, no se persiste y cada
  // tarjeta mantiene su estado aunque cambie el filtro o la página.
  const [expandedTripIds, setExpandedTripIds] = useState<ReadonlySet<string>>(() => new Set())
  // Cada pantalla tiene una sola sección y una sola página; cambiar el filtro la reinicia.
  // La última página visitada se recuerda por ámbito para sobrevivir la ida al editor y la vuelta.
  const filterKey: TripFilter = scope === 'finished' ? 'all' : filter
  const [pageState, setPageState] = useState<{ filter: TripFilter; page: number }>(() => ({
    filter: filterKey,
    page: rememberedPageOf(scope),
  }))
  const { trashTrip } = useTrashCommands()
  const [deletingTripId, setDeletingTripId] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  // Los fletes y sus gastos llegan de la API después del primer render; la caché compartida los
  // reutiliza al volver. Un fallo requerido sin datos en caché muestra el aviso con reintento;
  // la cabecera, los filtros y las acciones siguen usables.
  const loading = !loadError.failed && (tripsQuery.isPending || expensesQuery.isPending)

  const sortedTrips = useMemo(() => sortTripsNewestFirst(trips), [trips])
  const scopedTrips = useMemo(
    () => sortedTrips.filter((trip) => (scope === 'finished' ? trip.finished : !trip.finished)),
    [sortedTrips, scope],
  )
  const filteredTrips = useMemo(
    () =>
      scope === 'finished'
        ? scopedTrips
        : scopedTrips.filter((trip) => matchesTripFilter(trip, filter)),
    [scopedTrips, filter, scope],
  )
  const groupSections = useMemo(() => {
    const groups = tripListSectionsOf(filteredTrips)
    return [
      scope === 'finished'
        ? ({ key: 'finished', title: 'Terminados', ...groups.finished } as const)
        : ({ key: 'unfinished', title: 'Sin terminar', ...groups.unfinished } as const),
    ] as const
  }, [filteredTrips, scope])
  const activeSection = groupSections[0]
  const sectionTotal = activeSection.dated.length + activeSection.undated.length
  const requestedPage = pageState.filter === filterKey ? pageState.page : 0
  const page = tripListPageOf(
    { dated: activeSection.dated, undated: activeSection.undated },
    tripListPageClamped(requestedPage, sectionTotal),
  )
  const pageResolved = !loading && !loadError.failed
  if (
    pageResolved &&
    (pageState.filter !== filterKey || pageState.page !== page.page)
  ) {
    setPageState({ filter: filterKey, page: page.page })
  }
  useEffect(() => {
    if (!pageResolved) return
    rememberPageOf(scope, page.page)
  }, [pageResolved, scope, page.page])
  const visibleTripIds = page.items.map((trip) => trip.id)
  const currentMonthCount = useMemo(
    () => tripsInCurrentMonthOf(scopedTrips),
    [scopedTrips],
  )
  const heading = scope === 'finished' ? 'Fletes terminados' : 'Mis fletes'
  const emptyMessage =
    scope === 'finished'
      ? 'No hay fletes terminados'
      : sortedTrips.length === 0
        ? 'No hay fletes registrados'
        : scopedTrips.length === 0
          ? 'No hay fletes sin terminar'
          : null

  const toggleTripExpanded = (tripId: string) => {
    setExpandedTripIds((previous) => {
      const next = new Set(previous)
      if (next.has(tripId)) next.delete(tripId)
      else next.add(tripId)
      return next
    })
  }

  // Las acciones masivas actúan solo sobre los fletes del ámbito y filtro actuales de la pantalla.
  const expandFilteredTrips = () => {
    setExpandedTripIds((previous) => {
      const next = new Set(previous)
      for (const trip of filteredTrips) next.add(trip.id)
      return next
    })
  }

  const collapseFilteredTrips = () => {
    setExpandedTripIds((previous) => {
      const next = new Set(previous)
      for (const trip of filteredTrips) next.delete(trip.id)
      return next
    })
  }

  // El botón de dos fases muestra «Contraer todo» solo cuando todas las tarjetas visibles de la
  // página actual ya están desplegadas; si alguna está contraída, ofrece «Desplegar todo».
  const allVisibleTripsExpanded =
    visibleTripIds.length > 0 &&
    visibleTripIds.every((tripId) => expandedTripIds.has(tripId))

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
    const pending =
      (pendingCounts[tripPendingKey(trip.id)] ?? 0) > 0 ||
      tripExpenses.some(
        (expense) => (pendingCounts[expensePendingKey(expense.id)] ?? 0) > 0,
      )
    return (
      <TripRow
        key={trip.id}
        trip={trip}
        expenses={tripExpenses}
        balance={balanceOf(trip, tripExpenses)}
        expanded={expandedTripIds.has(trip.id)}
        pending={pending}
        onToggle={() => toggleTripExpanded(trip.id)}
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
              fallback={scope === 'finished' ? '/fletes' : '/'}
              className="min-h-12 min-w-12 shrink-0 border border-gray-200 bg-white text-gray-900 hover:bg-gray-50"
            />
            <h1 id="trip-list-title" className="truncate text-xl font-semibold text-gray-900">
              {heading}
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {!loading && !loadError.failed && (
              <span className="text-xs font-medium text-gray-500 tabular-nums">
                {countLabelOf(scopedTrips.length)}
              </span>
            )}
            <Link
              to="/fletes/papelera"
              aria-label="Papelera"
              className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-900 transition-colors hover:bg-gray-50"
            >
              <i aria-hidden="true" className="pi pi-trash" />
            </Link>
          </div>
        </div>

        <div className="hidden items-end justify-between gap-4 lg:flex">
          <div className="flex min-w-0 items-center gap-3">
            {scope === 'finished' && (
              <BackButton
                label="Volver atrás"
                fallback="/fletes"
                className="min-h-12 min-w-12 shrink-0 border border-gray-200 bg-white text-gray-900 hover:bg-gray-50"
              />
            )}
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="text-2xl font-semibold text-gray-900">{heading}</h1>
              {!loading && !loadError.failed && (
                <p className="text-sm text-gray-600">{desktopSubtitleOf(currentMonthCount)}</p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              to="/fletes/papelera"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-gray-900 transition-colors hover:bg-gray-50"
            >
              <i aria-hidden="true" className="pi pi-trash" />
              <span>Papelera</span>
            </Link>
          </div>
        </div>

        {scope === 'unfinished' && (
          <div
            role="group"
            aria-label="Filtrar fletes"
            className="flex flex-wrap items-center gap-2"
          >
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
            <Link
              to="/fletes/terminados"
              className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-md border border-gray-300 bg-white px-4 text-sm font-medium text-gray-900 transition-colors hover:bg-gray-50"
            >
              <i aria-hidden="true" className="pi pi-check-circle" />
              <span>Ver fletes terminados</span>
            </Link>
          </div>
        )}
      </header>

      <div className="px-4 pb-8 pt-4 lg:px-0 lg:pb-0 lg:pt-6">
        {loadError.failed ? (
          <LoadErrorState
            title="No pudimos cargar los fletes"
            message={loadError.message}
            retrying={loadError.retrying}
            onRetry={loadError.retry}
          />
        ) : loading ? (
          <LoadingState label="Cargando fletes" />
        ) : scopedTrips.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-600">
            {emptyMessage}
          </p>
        ) : filteredTrips.length === 0 ? (
          <p
            role="status"
            className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-600"
          >
            {tripFilterEmptyMessageOf(filter)}
          </p>
        ) : (
          <div className="flex flex-col gap-4 lg:gap-6">
            <div
              role="group"
              aria-label="Acciones de los fletes"
              className="flex flex-wrap items-center justify-end gap-2"
            >
              <button
                type="button"
                aria-expanded={allVisibleTripsExpanded}
                onClick={
                  allVisibleTripsExpanded ? collapseFilteredTrips : expandFilteredTrips
                }
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border-0 bg-transparent px-2 py-2 text-xs font-medium text-gray-600 transition-colors hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2"
              >
                <i
                  aria-hidden="true"
                  className={cn(
                    'pi',
                    allVisibleTripsExpanded ? 'pi-chevron-down' : 'pi-chevron-right',
                  )}
                />
                <span>{allVisibleTripsExpanded ? 'Contraer todo' : 'Desplegar todo'}</span>
              </button>
            </div>
            <div className="flex flex-col gap-6 lg:gap-8">
              {sectionTotal > 0 && (
                <TripListSection
                  sectionKey={activeSection.key}
                  title={activeSection.title}
                  page={page}
                  onPageChange={(nextPage) => {
                    setPageState({ filter: filterKey, page: nextPage })
                  }}
                  renderRow={renderRow}
                />
              )}
            </div>
          </div>
        )}
      </div>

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

/** Pantalla independiente para los fletes terminados, accesible desde «Ver fletes terminados». */
export function FinishedTripsScreen() {
  return <TripListScreen scope="finished" />
}
