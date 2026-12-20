import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { LoadingState } from '../../../components/ui/LoadingSpinner'
import { formatMonthYear, formatMonthYearLower, formatShortDate } from '../../../lib/date'
import { cn } from '../../../lib/utils'
import { listExpensesFromApi, replaceAllExpensesInApi } from '../data/apiExpenseRepository'
import {
  queryKeys,
  storeAllExpensesInCache,
  useExpensesQuery,
  useTripsQuery,
} from '../data/queries'
import type { Expense } from '../domain/expense'
import {
  expenseCategoryFilterLabels,
  expenseCategoryFilters,
  type ExpenseCategoryFilter,
} from '../domain/expenseCategories'
import { expenseEffectiveDateOf } from '../domain/expenseOrder'
import type { Trip } from '../domain/trip'
import { filterMovementsByCategory, movementsOf } from '../domain/movements'
import { monthlySummaryOf } from '../domain/monthlySummary'
import { BackButton } from './BackButton'
import { ConfirmDialog } from './ConfirmDialog'
import { ExpenseDialog } from './ExpenseDialog'
import { MonthlySummaryCard } from './MonthlySummaryCard'
import { MovementList } from './MovementList'

/** Cantidad visible de movimientos: `N registros` con singular/plural. */
const countLabelOf = (count: number): string =>
  `${count} ${count === 1 ? 'registro' : 'registros'}`

const primaryActionClass =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700'

/** Subtítulo dinámico de escritorio con el período local en es-CL. */
const desktopSubtitleOf = (period: string): string => {
  const sentence = 'Resumen de combustible, peajes y otros gastos asociados a tus fletes'
  return period === '' ? `${sentence}.` : `${sentence} de ${period}.`
}

/**
 * Título de la confirmación con el nombre visible del movimiento: su concepto o, si no tiene, su
 * fecha efectiva. Nunca un ordinal que la lista unificada y filtrada no muestra.
 */
const deleteTitleOf = (expense: Expense | undefined, trips: readonly Trip[]): string => {
  const concept = expense?.concept.trim() ?? ''
  if (concept !== '') return `¿Eliminar gasto «${concept}»?`

  const date =
    expense === undefined ? '' : formatShortDate(expenseEffectiveDateOf(expense, trips))
  return date === '' ? '¿Eliminar este gasto?' : `¿Eliminar gasto del ${date}?`
}

type DialogTarget = { mode: 'create' } | { mode: 'edit'; expenseId: string }

/**
 * Pantalla «Mis gastos» (S5, S8): cabecera con período y acción principal, chips de categoría,
 * resumen mensual del mes calendario actual y lista unificada «Movimientos registrados» con
 * cargas de combustible y gastos.
 *
 * En móvil la cabecera es fija con volver, la acción principal vive al pie y el listado toma el
 * formato de dos líneas; en escritorio el resumen va a la izquierda y la lista a la derecha. El
 * modal «Anotar gasto en flete» crea y edita gastos, y eliminarlos pregunta con `ConfirmDialog`.
 * Los gastos y los fletes del selector se leen de la API, preservando las categorías, los filtros,
 * la fecha efectiva de los gastos y los gastos generales con `tripId: null`.
 */
export function ExpensesScreen() {
  const queryClient = useQueryClient()
  const tripsQuery = useTripsQuery()
  const expensesQuery = useExpensesQuery()
  const trips = tripsQuery.data ?? []
  const expenses = expensesQuery.data ?? []

  // Los gastos y los fletes llegan de la API después del primer render; la caché compartida los
  // reutiliza al volver. Una mutación actualiza la lista cacheada antes de cerrar el diálogo.
  const loading = tripsQuery.isPending || expensesQuery.isPending
  const [filter, setFilter] = useState<ExpenseCategoryFilter>('all')
  const [dialogTarget, setDialogTarget] = useState<DialogTarget | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const finishedTripIds = new Set(
    trips.filter((trip) => trip.finished).map((trip) => trip.id),
  )
  const belongsToFinishedTrip = (tripId: string | null): boolean =>
    tripId !== null && finishedTripIds.has(tripId)
  const lockedExpenseIds = new Set(
    expenses.filter((expense) => belongsToFinishedTrip(expense.tripId)).map((expense) => expense.id),
  )

  const movements = movementsOf(trips, expenses)
  const visibleMovements = filterMovementsByCategory(movements, filter)
  const summary = monthlySummaryOf(trips, expenses)
  const countLabel = countLabelOf(visibleMovements.length)
  const currentPeriod = formatMonthYear()
  const desktopSubtitle = desktopSubtitleOf(formatMonthYearLower())

  const editingExpense =
    dialogTarget?.mode === 'edit'
      ? expenses.find((expense) => expense.id === dialogTarget.expenseId)
      : undefined
  const editingExpenseLocked =
    editingExpense !== undefined && belongsToFinishedTrip(editingExpense.tripId)
  const dialogOpen =
    dialogTarget !== null &&
    (dialogTarget.mode === 'create' || editingExpense !== undefined)

  /** El gasto cuya eliminación espera confirmación, para nombrarlo como se ve en la lista. */
  const deletingExpense =
    deletingId === null ? undefined : expenses.find((expense) => expense.id === deletingId)

  /** Lista vigente de gastos; si la carga inicial sigue pendiente, la espera antes de editar. */
  const currentExpenses = async (): Promise<Expense[] | null> => {
    const cached = queryClient.getQueryData<Expense[]>(queryKeys.expenses)
    if (cached !== undefined) return cached
    try {
      return await queryClient.query({
        queryKey: queryKeys.expenses,
        queryFn: listExpensesFromApi,
      })
    } catch {
      return null
    }
  }

  /**
   * Aplica en la API solo los gastos tocados y los eliminados: `PUT /expenses` hace merge por id
   * sobre lo guardado, así un gasto protegido de un flete terminado nunca viaja en el payload de
   * otra edición.
   */
  const replaceExpenses = useMutation({
    mutationFn: ({ changed, removed }: { changed: Expense[]; removed: string[] }) =>
      replaceAllExpensesInApi(changed, removed),
    onSuccess: (applied) => storeAllExpensesInCache(queryClient, applied),
  })

  /** Guarda un alta o edición del modal en la API y refleja la lista completa que devuelve. */
  const handleSave = async (saved: Expense) => {
    if (belongsToFinishedTrip(saved.tripId)) return
    const current = await currentExpenses()
    if (current === null) return
    const existing = current.find((expense) => expense.id === saved.id)
    if (existing !== undefined && belongsToFinishedTrip(existing.tripId)) return

    try {
      await replaceExpenses.mutateAsync({ changed: [saved], removed: [] })
    } catch (error) {
      console.error('Failed to save expenses in API', error)
      return
    }
    setDialogTarget(null)
  }

  /** Confirmación aceptada: borra ese gasto de la API y refleja la lista que devuelve. */
  const handleConfirmDelete = async () => {
    if (deletingId === null) return
    if (deletingExpense !== undefined && belongsToFinishedTrip(deletingExpense.tripId)) return
    const current = await currentExpenses()
    if (current === null) return

    try {
      await replaceExpenses.mutateAsync({ changed: [], removed: [deletingId] })
    } catch (error) {
      console.error('Failed to delete expense in API', error)
      return
    }
    setDeletingId(null)
  }

  const openCreate = () => setDialogTarget({ mode: 'create' })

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
          <div className="flex shrink-0 flex-col items-end">
            {!loading && (
              <span className="text-xs font-medium text-gray-500 tabular-nums">{countLabel}</span>
            )}
            <span className="text-xs font-medium text-gray-500">{currentPeriod}</span>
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

        <div
          role="group"
          aria-label="Filtrar gastos"
          className="flex items-center gap-2 overflow-x-auto"
        >
          {expenseCategoryFilters.map((value) => {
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
                {expenseCategoryFilterLabels[value]}
              </button>
            )
          })}
        </div>
      </header>

      <div className="px-4 pb-24 pt-4 lg:px-0 lg:pb-0 lg:pt-6">
        {loading ? (
          <LoadingState label="Cargando gastos" />
        ) : (
          <div className="grid gap-4 lg:grid-cols-12 lg:items-start lg:gap-6">
            <div className="lg:col-span-4">
              <MonthlySummaryCard summary={summary} />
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
                  movements={visibleMovements}
                  lockedExpenseIds={lockedExpenseIds}
                  onOpenExpense={(expenseId) =>
                    setDialogTarget({ mode: 'edit', expenseId })
                  }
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
          onCancel={() => setDialogTarget(null)}
          locked={editingExpenseLocked}
          onSave={handleSave}
          onDelete={(id) => {
            setDialogTarget(null)
            setDeletingId(id)
          }}
        />
      )}

      <ConfirmDialog
        open={deletingId !== null}
        title={deleteTitleOf(deletingExpense, trips)}
        description="Se quita de la lista de gastos y deja de aparecer en su flete, si tiene uno. Los demás gastos y los viajes quedan como están."
        confirmLabel="Sí, eliminar gasto"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingId(null)}
      />
    </section>
  )
}
