import { useState } from 'react'
import { LoadErrorState } from '../../../shared/ui/LoadErrorState'
import { LoadingState } from '../../../shared/ui/LoadingSpinner'
import { formatSavedTime } from '../../../shared/lib/date'
import { formatMoney } from '../../../shared/lib/number'
import { useTrashQuery } from '../data/queries'
import { usePendingCountsByEntity } from '../data/offlinePending'
import { expensePendingKey, tripPendingKey } from '../data/offlineService'
import { useLoadErrorState } from '../../../shared/lib/useLoadErrorState'
import { useTrashCommands } from '../data/useTrashCommands'
import { isContentfulAdvance } from '../domain/advance'
import { isContentfulExpense } from '../domain/expense'
import type { TrashedTrip } from '../domain/trip'
import {
  advanceTotalOf,
  expenseTotalOf,
  fuelLoadCountOf,
  fuelTotalOf,
} from '../domain/tripMetrics'
import { BackButton } from '../../../shared/ui/BackButton'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { countLabelOf } from './display'
import { PendingSyncBadge } from './PendingSyncBadge'
import { descriptionPartsOf, metaOf, routeOf } from './tripRowModel'

const noTrash: readonly TrashedTrip[] = []

function TrashCard({
  trip,
  restoring,
  pending,
  onRestore,
  onPermanentDelete,
}: {
  trip: TrashedTrip
  restoring: boolean
  pending: boolean
  onRestore: () => void
  onPermanentDelete: () => void
}) {
  const route = routeOf(trip)
  const meta = metaOf(trip)
  const descriptionParts = descriptionPartsOf(trip, trip.expenses)
  const deletedTime = formatSavedTime(trip.deletedAt)
  const deletedLabel = deletedTime === '' ? 'Eliminado' : `Eliminado ${deletedTime}`

  const summary = [
    {
      key: 'expenses',
      label: 'Gastos',
      total: expenseTotalOf(trip.expenses),
      count: countLabelOf(trip.expenses.filter(isContentfulExpense).length, 'gasto', 'gastos'),
    },
    {
      key: 'fuel',
      label: 'Combustible',
      total: fuelTotalOf(trip.fuelLoads),
      count: countLabelOf(fuelLoadCountOf(trip.fuelLoads), 'carga', 'cargas'),
    },
    {
      key: 'advances',
      label: 'Abonos',
      total: advanceTotalOf(trip.advances),
      count: countLabelOf(trip.advances.filter(isContentfulAdvance).length, 'abono', 'abonos'),
    },
  ] as const

  return (
    <li>
      <article className="flex h-full flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4">
        <header className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-gray-500 tabular-nums">{meta}</span>
            {pending && <PendingSyncBadge />}
          </div>
          <h2 className="text-base font-semibold leading-snug text-gray-900 wrap-break-word">
            {route}
          </h2>
        </header>

        {descriptionParts.length > 0 && (
          <p className="text-sm text-gray-600 wrap-break-word tabular-nums">
            {descriptionParts.join(' · ')}
          </p>
        )}

        <p className="text-xs font-medium text-gray-600">{deletedLabel}</p>

        <dl className="grid grid-cols-3 gap-2 border-t border-gray-100 pt-2">
          {summary.map((item) => (
            <div key={item.key} className="flex min-w-0 flex-col">
              <dt className="text-xs font-medium text-gray-500">{item.label}</dt>
              <dd className="text-sm font-semibold tabular-nums text-gray-900">
                {formatMoney(item.total)}
              </dd>
              <dd className="text-xs text-gray-600 tabular-nums">{item.count}</dd>
            </div>
          ))}
        </dl>

        <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-2">
          <button
            type="button"
            disabled={restoring}
            onClick={onRestore}
            className="inline-flex min-h-12 items-center justify-center rounded-md bg-blue-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Restaurar
          </button>
          <button
            type="button"
            disabled={restoring}
            onClick={onPermanentDelete}
            className="inline-flex min-h-12 items-center justify-center rounded-md border border-red-200 bg-white px-3 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            Eliminar definitivamente
          </button>
        </div>
      </article>
    </li>
  )
}

export function TrashScreen() {
  const trashQuery = useTrashQuery()
  const loadError = useLoadErrorState([trashQuery])
  const { restoreTrip, permanentlyDeleteTrip } = useTrashCommands()
  const pendingCounts = usePendingCountsByEntity()
  const trash = trashQuery.data ?? noTrash
  const loading = !loadError.failed && trashQuery.isPending

  const [restoringId, setRestoringId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [pendingPermanentDelete, setPendingPermanentDelete] = useState<TrashedTrip | null>(
    null,
  )
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const handleRestore = async (trip: TrashedTrip) => {
    setActionError(null)
    setRestoringId(trip.id)
    const result = await restoreTrip(trip)
    setRestoringId(null)
    if (!result.ok) setActionError(result.error.message)
  }

  const openPermanentDelete = (trip: TrashedTrip) => {
    setActionError(null)
    setDeleteError(null)
    setPendingPermanentDelete(trip)
  }

  const cancelPermanentDelete = () => {
    setDeleteError(null)
    setPendingPermanentDelete(null)
  }

  const handleConfirmPermanentDelete = async () => {
    if (pendingPermanentDelete === null) return
    setDeleteError(null)
    const result = await permanentlyDeleteTrip(pendingPermanentDelete.id)
    if (result.ok) {
      setDeleteError(null)
      setPendingPermanentDelete(null)
      return
    }
    setDeleteError(result.error.message)
  }

  return (
    <section aria-labelledby="trash-title">
      <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-gray-200 bg-white px-4 py-3 lg:static lg:border-0 lg:bg-transparent lg:px-0 lg:py-0">
        <div className="flex min-w-0 items-center gap-2">
          <BackButton
            label="Volver atrás"
            fallback="/fletes"
            className="min-h-12 min-w-12 shrink-0 border border-gray-200 bg-white text-gray-900 hover:bg-gray-50 lg:hidden"
          />
          <h1 id="trash-title" className="truncate text-xl font-semibold text-gray-900 lg:text-2xl">
            Papelera
          </h1>
        </div>
      </header>

      <div className="flex flex-col gap-4 px-4 pb-8 pt-4 lg:px-0 lg:pt-6">
        <p className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
          Los fletes eliminados se guardan 30 días y después se borran definitivamente.
        </p>

        {actionError !== null && (
          <p
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            {actionError}
          </p>
        )}

        {loadError.failed ? (
          <LoadErrorState
            title="No pudimos cargar la papelera"
            message={loadError.message}
            retrying={loadError.retrying}
            onRetry={loadError.retry}
          />
        ) : loading ? (
          <LoadingState label="Cargando papelera" />
        ) : trash.length === 0 ? (
          <p
            role="status"
            className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-600"
          >
            La papelera está vacía
          </p>
        ) : (
          <ul className="grid gap-3 lg:grid-cols-2 lg:gap-4">
            {trash.map((trip) => (
              <TrashCard
                key={trip.id}
                trip={trip}
                restoring={restoringId === trip.id}
                pending={
                  (pendingCounts[tripPendingKey(trip.id)] ?? 0) > 0 ||
                  trip.expenses.some(
                    (expense) =>
                      (pendingCounts[expensePendingKey(expense.id)] ?? 0) > 0,
                  )
                }
                onRestore={() => {
                  void handleRestore(trip)
                }}
                onPermanentDelete={() => openPermanentDelete(trip)}
              />
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={pendingPermanentDelete !== null}
        title="¿Eliminar definitivamente este flete?"
        description="El flete y todos sus datos se borrarán para siempre. Esta acción no se puede deshacer."
        confirmLabel="Sí, eliminar definitivamente"
        errorMessage={deleteError}
        onConfirm={handleConfirmPermanentDelete}
        onCancel={cancelPermanentDelete}
      />
    </section>
  )
}
