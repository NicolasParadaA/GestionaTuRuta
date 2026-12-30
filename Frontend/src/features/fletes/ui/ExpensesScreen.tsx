import { useMemo, useState } from 'react'
import { LoadErrorState } from '../../../shared/ui/LoadErrorState'
import { LoadingState } from '../../../shared/ui/LoadingSpinner'
import {
  formatMonthYear,
  formatMonthYearLower,
  formatShortDate,
  normalizeDate,
} from '../../../shared/lib/date'
import { cn } from '../../../shared/lib/utils'
import { useExpenseCommands } from '../data/useExpenseCommands'
import { useExpensesQuery, useTripsQuery } from '../data/queries'
import { usePendingCountsByEntity } from '../data/offlinePending'
import { useLoadErrorState } from '../../../shared/lib/useLoadErrorState'
import type { Expense } from '../domain/expense'
import { isExpenseLockedByFinishedTrip } from '../domain/finishedLock'
import { movementCategoryLabelOf } from '../domain/movements'
import type { Trip } from '../domain/trip'
import {
  defaultExpenseFilters,
  expenseSummaryOf,
  filterMovementsWithFilters,
  isDefaultExpenseFilters,
  type ExpenseFilters,
} from '../domain/expenseFilters'
import { movementsOf } from '../domain/movements'
import { monthlyBalanceInRangeOf, monthlyBalanceLabels } from '../domain/monthlyBalance'
import { monthlySummaryLabels } from '../domain/monthlySummary'
import { BackButton } from '../../../shared/ui/BackButton'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { ExpenseDialog } from './ExpenseDialog'
import { ExpenseFilterPanel } from './ExpenseFilterPanel'
import { MonthlyBalanceCard } from './MonthlyBalanceCard'
import { MonthlySummaryCard } from './MonthlySummaryCard'
import { MovementList } from './MovementList'
import { countLabelOf } from './display'
import { expenseMovementsPageOf, expenseMovementsPageSizeOf } from '../domain/expenseMovementsPage'
import { scrollExpenseMovementsToTop } from './expenseMovementsPagination'
import { useIsDesktop } from './tripFormLayout'

const primaryActionClass =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700'

/** Listas vacías estables para cuando la API aún no entrega datos. */
const noTrips: readonly Trip[] = []
const noExpenses: readonly Expense[] = []

/** Texto de período común a los subtítulos de la pantalla. */
const summarySentence = 'Resumen de combustible y gastos por categoría asociados a tus fletes'

/** Subtítulo de escritorio con el alcance real de los filtros, en es-CL. */
const desktopSubtitleOf = (filters: ExpenseFilters, defaults: ExpenseFilters): string => {
  const from = normalizeDate(filters.dateFrom)
  const to = normalizeDate(filters.dateTo)
  if (from === defaults.dateFrom && to === defaults.dateTo) {
    return `${summarySentence} de ${formatMonthYearLower()}.`
  }
  if (from === '' && to === '') return `${summarySentence}.`
  if (from !== '' && to !== '') {
    return `${summarySentence} del ${formatShortDate(from)} al ${formatShortDate(to)}.`
  }
  if (from !== '') return `${summarySentence} desde el ${formatShortDate(from)}.`
  return `${summarySentence} hasta el ${formatShortDate(to)}.`
}

/** Copia visible que documenta qué período se está listando y los filtros por defecto. */
const filterScopeTextOf = (filters: ExpenseFilters, defaults: ExpenseFilters): string => {
  const from = normalizeDate(filters.dateFrom)
  const to = normalizeDate(filters.dateTo)
  if (from === defaults.dateFrom && to === defaults.dateTo) {
    return `Mostrando movimientos de ${formatMonthYearLower()}.`
  }
  if (from === '' && to === '') return 'Mostrando todos los movimientos.'
  if (from !== '' && to !== '') {
    return `Mostrando movimientos del ${formatShortDate(from)} al ${formatShortDate(to)}.`
  }
  if (from !== '') return `Mostrando movimientos desde el ${formatShortDate(from)}.`
  return `Mostrando movimientos hasta el ${formatShortDate(to)}.`
}

/**
 * Título de la confirmación con la etiqueta visible de la categoría del gasto. Nunca un ordinal que
 * la lista unificada y filtrada no muestra.
 */
const deleteTitleOf = (expense: Expense | undefined): string =>
  expense === undefined
    ? '¿Eliminar este gasto?'
    : `¿Eliminar gasto «${movementCategoryLabelOf(expense.category)}»?`

type DialogTarget = { mode: 'create' } | { mode: 'edit'; expenseId: string }

/**
 * Pantalla «Mis gastos» (S10): cabecera con período y acción principal, filtros combinables por
 * rango de fechas inclusivo, categoría y método de pago, resumen de los movimientos filtrados y
 * lista unificada «Movimientos registrados» con cargas de combustible y gastos.
 *
 * Los filtros parten en el mes calendario local actual y «Limpiar filtros» vuelve a ese valor por
 * defecto: así la lista, el resumen y el total de litros miran el mismo período y el resumen
 * mensual nunca contradice una lista histórica. Los filtros se combinan entre sí; el rango de
 * fechas incluye ambos bordes y, sin rango, también se listan los movimientos sin fecha.
 *
 * En móvil la cabecera es fija con volver y la acción principal vive al pie; en escritorio el
 * resumen va a la izquierda y la lista a la derecha. El modal «Anotar gasto en flete» crea y
 * edita gastos, y eliminarlos pregunta con `ConfirmDialog`.
 */
export function ExpensesScreen() {
  const tripsQuery = useTripsQuery()
  const expensesQuery = useExpensesQuery()
  const loadError = useLoadErrorState([tripsQuery, expensesQuery])
  const trips = tripsQuery.data ?? noTrips
  const expenses = expensesQuery.data ?? noExpenses
  const pendingCounts = usePendingCountsByEntity()
  const { saveExpense, deleteExpense } = useExpenseCommands(trips)
  const defaultFilters = defaultExpenseFilters()

  // Los gastos y los fletes llegan de la API después del primer render; la caché compartida los
  // reutiliza al volver. Un fallo requerido sin datos en caché muestra el aviso con reintento
  // en vez del resumen en cero o el estado vacío; la cabecera y las acciones siguen usables.
  const loading = !loadError.failed && (tripsQuery.isPending || expensesQuery.isPending)
  const [filters, setFilters] = useState<ExpenseFilters>(defaultFilters)
  const [pageState, setPageState] = useState<{ filters: ExpenseFilters; page: number }>({
    filters,
    page: 0,
  })
  const [dialogTarget, setDialogTarget] = useState<DialogTarget | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const movements = useMemo(() => movementsOf(trips, expenses), [trips, expenses])
  const visibleMovements = useMemo(
    () => filterMovementsWithFilters(movements, filters),
    [movements, filters],
  )
  const summary = useMemo(
    () => expenseSummaryOf(trips, expenses, filters),
    [trips, expenses, filters],
  )
  const balance = useMemo(
    () => monthlyBalanceInRangeOf(trips, expenses, filters.dateFrom, filters.dateTo),
    [trips, expenses, filters.dateFrom, filters.dateTo],
  )
  const pageFilterChanged = pageState.filters !== filters
  const isDesktop = useIsDesktop()
  const pageSize = expenseMovementsPageSizeOf(isDesktop)
  const requestedPage = pageFilterChanged ? 0 : pageState.page
  const movementsPage = useMemo(
    () => expenseMovementsPageOf(visibleMovements, requestedPage, pageSize),
    [visibleMovements, requestedPage, pageSize],
  )
  if (pageFilterChanged || movementsPage.page !== pageState.page) {
    setPageState({ filters, page: movementsPage.page })
  }
  const countLabel = countLabelOf(visibleMovements.length)
  const currentPeriod = formatMonthYear()
  const filtersAreDefault = isDefaultExpenseFilters(filters)
  const dateRangeIsDefault =
    normalizeDate(filters.dateFrom) === defaultFilters.dateFrom &&
    normalizeDate(filters.dateTo) === defaultFilters.dateTo
  const desktopSubtitle = desktopSubtitleOf(filters, defaultFilters)
  const scopeText = filterScopeTextOf(filters, defaultFilters)

  const editingExpense =
    dialogTarget?.mode === 'edit'
      ? expenses.find((expense) => expense.id === dialogTarget.expenseId)
      : undefined
  const editingExpenseLocked =
    editingExpense !== undefined && isExpenseLockedByFinishedTrip(editingExpense, trips)
  const dialogOpen =
    dialogTarget !== null &&
    (dialogTarget.mode === 'create' || editingExpense !== undefined)

  /** El gasto cuya eliminación espera confirmación, para nombrarlo como se ve en la lista. */
  const deletingExpense =
    deletingId === null ? undefined : expenses.find((expense) => expense.id === deletingId)

  /** Guarda un alta o edición del modal en la API y cierra el diálogo solo si confirma. */
  const handleSave = async (saved: Expense) => {
    setDialogError(null)
    const result = await saveExpense(saved)
    if (result.ok) {
      setDialogError(null)
      setDialogTarget(null)
      return
    }
    setDialogError(result.error.message)
  }

  /** Confirmación aceptada: borra ese gasto de la API y cierra solo si confirma. */
  const handleConfirmDelete = async () => {
    if (deletingId === null) return
    setDeleteError(null)
    const result = await deleteExpense(deletingId, deletingExpense)
    if (result.ok) {
      setDeleteError(null)
      setDeletingId(null)
      return
    }
    setDeleteError(result.error.message)
  }

  const openCreate = () => {
    setDialogError(null)
    setDialogTarget({ mode: 'create' })
  }

  const openEdit = (expenseId: string) => {
    setDialogError(null)
    setDialogTarget({ mode: 'edit', expenseId })
  }

  const closeDialog = () => {
    setDialogError(null)
    setDialogTarget(null)
  }

  const handlePageChange = (page: number) => {
    setPageState({ filters, page })
    scrollExpenseMovementsToTop()
  }

  const cancelDelete = () => {
    setDeleteError(null)
    setDeletingId(null)
  }

  return (
    <section aria-label="Mis gastos">
      <header className="sticky top-0 z-10 flex flex-col gap-2 border-b border-gray-200 bg-white px-4 py-3 lg:static lg:gap-6 lg:border-0 lg:bg-transparent lg:px-0 lg:py-0">
        <div className="flex items-center justify-between gap-2 lg:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <BackButton
              label="Volver atrás"
              fallback="/"
              className="min-h-12 min-w-12 shrink-0 border border-gray-200 bg-white text-gray-900 hover:bg-gray-50"
            />
            <h1 className="truncate text-xl font-semibold text-gray-900">Mis gastos</h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="flex flex-col items-end">
              {!loading && !loadError.failed && (
                <span className="text-xs font-medium text-gray-500 tabular-nums">
                  {countLabel}
                </span>
              )}
              <span className="text-xs font-medium text-gray-500">{currentPeriod}</span>
            </div>
          </div>
        </div>

        <div className="hidden items-end justify-between gap-4 lg:flex">
          <div className="flex flex-col gap-1">
            <h1 className="text-2xl font-semibold text-gray-900">Mis gastos</h1>
            <p className="text-sm text-gray-600">{desktopSubtitle}</p>
          </div>
          <button type="button" onClick={openCreate} className={primaryActionClass}>
            <i aria-hidden="true" className="pi pi-plus" />
            <span>Anotar gasto en flete</span>
          </button>
        </div>
      </header>

      <div className="flex flex-col gap-4 px-4 pb-24 pt-4 lg:gap-6 lg:px-0 lg:pb-0 lg:pt-6">
        <ExpenseFilterPanel
          filters={filters}
          isDefault={filtersAreDefault}
          scopeText={scopeText}
          onChange={setFilters}
          onClear={() => setFilters(defaultFilters)}
        />

        {loading ? (
          <LoadingState label="Cargando gastos" />
        ) : loadError.failed ? (
          <LoadErrorState
            title="No pudimos cargar los gastos"
            message={loadError.message}
            retrying={loadError.retrying}
            onRetry={loadError.retry}
          />
        ) : (
          <div className="grid gap-4 lg:grid-cols-12 lg:items-start lg:gap-6">
            <div className="flex flex-col gap-4 lg:col-span-4">
              <MonthlySummaryCard
                summary={summary}
                totalLabel={
                  filtersAreDefault
                    ? monthlySummaryLabels.totalSpent
                    : 'Total gastado con filtros'
                }
                ariaLabel={
                  filtersAreDefault ? 'Resumen mensual' : 'Resumen de gastos filtrados'
                }
              />
              <MonthlyBalanceCard
                balance={balance}
                ariaLabel={dateRangeIsDefault ? 'Saldo del mes' : 'Saldo del período'}
                title={
                  dateRangeIsDefault ? monthlyBalanceLabels.title : 'Saldo del período'
                }
              />
            </div>

            <section
              aria-label="Detalle de gastos"
              className="flex flex-col gap-2 lg:col-span-8"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-gray-900">Movimientos registrados</h2>
                <span className="text-xs font-medium text-gray-500 tabular-nums">
                  {countLabel}
                </span>
              </div>

              {movements.length === 0 ? (
                <p
                  role="status"
                  className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-600"
                >
                  Todavía no hay gastos guardados. Los que anotes en un flete aparecerán aquí.
                </p>
              ) : visibleMovements.length === 0 ? (
                <p
                  role="status"
                  className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-600"
                >
                  No hay movimientos que coincidan con este filtro.
                </p>
              ) : (
                <MovementList
                  page={movementsPage}
                  trips={trips}
                  pendingCounts={pendingCounts}
                  onOpenExpense={openEdit}
                  onPageChange={handlePageChange}
                />
              )}
            </section>
          </div>
        )}
      </div>

      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white px-4 py-3 lg:hidden">
        <button type="button" onClick={openCreate} className={cn(primaryActionClass, 'w-full')}>
          <i aria-hidden="true" className="pi pi-plus" />
          <span>Anotar gasto en flete</span>
        </button>
      </footer>

      {dialogOpen && dialogTarget !== null && (
        <ExpenseDialog
          key={dialogTarget.mode === 'edit' ? dialogTarget.expenseId : 'new'}
          expense={dialogTarget.mode === 'edit' ? (editingExpense ?? null) : null}
          trips={trips}
          onCancel={closeDialog}
          locked={editingExpenseLocked}
          errorMessage={dialogError}
          onSave={handleSave}
          onDelete={(id) => {
            setDialogError(null)
            setDialogTarget(null)
            setDeleteError(null)
            setDeletingId(id)
          }}
        />
      )}

      <ConfirmDialog
        open={deletingId !== null}
        title={deleteTitleOf(deletingExpense)}
        description="Se quita de la lista de gastos y deja de aparecer en su flete, si tiene uno. Los demás gastos y los viajes quedan como están."
        confirmLabel="Sí, eliminar gasto"
        errorMessage={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={cancelDelete}
      />
    </section>
  )
}
