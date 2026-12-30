import { cloneElement, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { InputText } from 'primereact/inputtext'
import { Paginator } from 'primereact/paginator'
import type { PaginatorProps } from 'primereact/paginator'
import { formatSavedTime } from '../../../shared/lib/date'
import { formatMoney } from '../../../shared/lib/number'
import { cn } from '../../../shared/lib/utils'
import { useLoadErrorState } from '../../../shared/lib/useLoadErrorState'
import { BackButton } from '../../../shared/ui/BackButton'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { LoadErrorState } from '../../../shared/ui/LoadErrorState'
import { LoadingState } from '../../../shared/ui/LoadingSpinner'
import { useCreditCommands } from '../data/useCreditCommands'
import { useTripsQuery } from '../data/queries'
import { usePendingCountsByEntity } from '../data/offlinePending'
import { creditPendingKey } from '../data/offlineService'
import {
  CREDITS_PAGE_SIZE,
  creditStatusFilterLabels,
  creditStatusFilters,
  creditSummaryLabels,
  creditSummaryOf,
  creditsOf,
  creditsPageOf,
  defaultCreditFilters,
  filterCredits,
  type CreditEntry,
  type CreditFilters,
} from '../domain/credits'
import { creditFuelDateTextOf, creditFuelGuideTextOf } from '../domain/fuelLoad'
import type { Trip } from '../domain/trip'
import { PendingSyncBadge } from './PendingSyncBadge'

const noTrips: readonly Trip[] = []

type PaginatorTemplateObject = Extract<NonNullable<PaginatorProps['template']>, object>

/** La misma plantilla accesible es-CL del resto de listas paginadas. */
const creditsPaginatorTemplate: PaginatorTemplateObject = {
  layout: 'FirstPageLink PrevPageLink PageLinks NextPageLink LastPageLink',
  FirstPageLink: (options) =>
    cloneElement(options.element, { 'aria-label': 'Primera página' }),
  PrevPageLink: (options) =>
    cloneElement(options.element, { 'aria-label': 'Página anterior' }),
  PageLinks: (options) =>
    cloneElement(options.element, { 'aria-label': `Página ${options.page + 1}` }),
  NextPageLink: (options) =>
    cloneElement(options.element, { 'aria-label': 'Página siguiente' }),
  LastPageLink: (options) =>
    cloneElement(options.element, { 'aria-label': 'Última página' }),
}

const scrollCreditsToTop = () => {
  const reduceMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
}

const statusLabelOf = (entry: CreditEntry): string =>
  entry.paid ? creditStatusFilterLabels.paid : creditStatusFilterLabels.pending

const amountTextOf = (entry: CreditEntry): string =>
  entry.amount === null ? 'Por completar' : formatMoney(entry.amount)

/** Recuadro con el total general de créditos y su desglose entre Pendiente y Pagado. */
function CreditsSummaryBox({ entries }: { entries: readonly CreditEntry[] }) {
  const summary = creditSummaryOf(entries)
  const items = [
    { key: 'total', label: creditSummaryLabels.total, value: summary.total, main: true },
    { key: 'pending', label: creditSummaryLabels.pending, value: summary.pending, main: false },
    { key: 'paid', label: creditSummaryLabels.paid, value: summary.paid, main: false },
  ] as const

  return (
    <section
      aria-label="Resumen de créditos"
      className="rounded-md border border-gray-200 bg-white p-4 lg:p-6"
    >
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {items.map((item) => (
          <div key={item.key} className="flex min-w-0 flex-col gap-1">
            <dt className="text-xs font-medium text-gray-500">{item.label}</dt>
            <dd
              className={cn(
                'font-mono font-semibold text-gray-900 tabular-nums',
                item.main ? 'text-2xl lg:text-3xl' : 'text-lg',
              )}
            >
              {formatMoney(item.value)}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function CreditRow({
  entry,
  disabled,
  pending,
  onRequestChange,
}: {
  entry: CreditEntry
  disabled: boolean
  pending: boolean
  onRequestChange: (entry: CreditEntry, paid: boolean) => void
}) {
  const dateText = creditFuelDateTextOf(entry.fuelDate)
  const guideText = creditFuelGuideTextOf(entry.fuelGuide)
  const statusLabel = statusLabelOf(entry)
  const amountText = amountTextOf(entry)
  const paidTime = entry.paid && entry.paidAt !== null ? formatSavedTime(entry.paidAt) : ''
  const tripGuide = entry.tripGuide.trim()

  return (
    <li>
      <article className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4 lg:grid lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] lg:items-center lg:gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-xs font-medium',
                entry.paid
                  ? 'bg-green-50 text-green-700'
                  : 'bg-amber-50 text-amber-700',
              )}
            >
              {statusLabel}
            </span>
            {pending && <PendingSyncBadge />}
          </div>
          <p className="mt-1 text-sm font-semibold text-gray-900 wrap-break-word">
            {entry.route}
          </p>
          {tripGuide !== '' && (
            <p className="text-xs font-medium text-gray-500 wrap-break-word">
              Guía del flete {tripGuide}
            </p>
          )}
          {paidTime !== '' && (
            <p className="text-xs text-gray-500 tabular-nums">Pagado el {paidTime}</p>
          )}
        </div>

        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
          <div className="flex min-w-0 flex-col gap-0.5">
            <dt className="font-medium text-gray-500">Fecha de carga</dt>
            <dd className="font-medium text-gray-900 tabular-nums wrap-break-word">
              {dateText}
            </dd>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <dt className="font-medium text-gray-500">Número de guía</dt>
            <dd className="font-medium text-gray-900 wrap-break-word">{guideText}</dd>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <dt className="font-medium text-gray-500">Método de pago</dt>
            <dd className="font-medium text-gray-900">{entry.methodLabel}</dd>
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <dt className="font-medium text-gray-500">Monto (CLP)</dt>
            <dd className="font-mono font-semibold text-gray-900 tabular-nums">
              {amountText}
            </dd>
          </div>
        </dl>

        <div className="flex flex-col gap-2 sm:flex-row lg:flex-col lg:items-end">
          <Link
            to={`/fletes/${entry.tripId}/editar`}
            className="inline-flex min-h-12 items-center justify-center rounded-md border border-gray-300 bg-white px-3 text-xs font-medium text-gray-900 transition-colors hover:bg-gray-50"
          >
            Editar flete
          </Link>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onRequestChange(entry, !entry.paid)}
            className={cn(
              'inline-flex min-h-12 items-center justify-center rounded-md px-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60',
              entry.paid
                ? 'border border-gray-300 bg-white text-gray-900 hover:bg-gray-50'
                : 'bg-blue-600 text-white hover:bg-blue-700',
            )}
          >
            {entry.paid ? 'Volver a pendiente' : 'Marcar pagado'}
          </button>
        </div>
      </article>
    </li>
  )
}

/**
 * Pantalla «Créditos» (S7/S9/S11): el total general y el desglose Pendiente/Pagado de las cargas
 * de combustible con método Shell o Copec de los fletes activos. Solo se filtra por estado
 * (Todos/Pendiente/Pagado) y por guía o flete; el orden es por fecha de carga más reciente con
 * las sin fecha al final y la lista se pagina de a 4. Marcar pagado o volver a pendiente pide
 * confirmación y actualiza la fecha/hora del pago; editar abre el editor del flete para
 * regularizar fecha o guía. Los créditos de fletes en la papelera no aparecen porque la consulta
 * de fletes activos ya los excluye.
 */
export function CreditsScreen() {
  const tripsQuery = useTripsQuery()
  const loadError = useLoadErrorState([tripsQuery])
  const trips = tripsQuery.data ?? noTrips
  const loading = !loadError.failed && tripsQuery.isPending
  const pendingCounts = usePendingCountsByEntity()
  const { setCreditPaid, settingCredit } = useCreditCommands()

  const [filters, setFilters] = useState<CreditFilters>(() => defaultCreditFilters())
  const [requestedPage, setRequestedPage] = useState(0)
  const [pendingChange, setPendingChange] = useState<{
    entry: CreditEntry
    paid: boolean
  } | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const entries = useMemo(() => creditsOf(trips), [trips])
  const visibleEntries = useMemo(
    () => filterCredits(entries, filters),
    [entries, filters],
  )
  const page = useMemo(
    () => creditsPageOf(visibleEntries, requestedPage),
    [visibleEntries, requestedPage],
  )

  const updateFilters = (next: CreditFilters) => {
    setFilters(next)
    setRequestedPage(0)
  }

  const handlePageChange = (nextPage: number) => {
    setRequestedPage(nextPage)
    scrollCreditsToTop()
  }

  const requestChange = (entry: CreditEntry, paid: boolean) => {
    setActionError(null)
    setPendingChange({ entry, paid })
  }

  const cancelChange = () => {
    setActionError(null)
    setPendingChange(null)
  }

  const confirmChange = async () => {
    if (pendingChange === null) return
    const { entry, paid } = pendingChange
    const result = await setCreditPaid(
      entry.tripId,
      entry.loadId,
      paid,
      paid ? new Date().toISOString() : null,
    )
    if (!result.ok) {
      setActionError(result.error.message)
      return
    }
    setActionError(null)
    setPendingChange(null)
  }

  const confirmingPaid = pendingChange?.paid === true
  const confirmTitle = confirmingPaid
    ? '¿Marcar este crédito como pagado?'
    : '¿Volver a pendiente?'
  const confirmDescription = confirmingPaid
    ? 'Se guardará la fecha y hora actual como momento del pago. Podrás volver a Pendiente cuando quieras.'
    : 'Se borrará la fecha y hora del pago y el crédito volverá a quedar Pendiente.'
  const confirmLabel = confirmingPaid ? 'Sí, marcar pagado' : 'Sí, volver a pendiente'

  return (
    <section aria-label="Créditos">
      <header className="sticky top-0 z-10 flex flex-col gap-2 border-b border-gray-200 bg-white px-4 py-3 lg:static lg:gap-6 lg:border-0 lg:bg-transparent lg:px-0 lg:py-0">
        <div className="flex min-w-0 items-center gap-2 lg:hidden">
          <BackButton
            label="Volver atrás"
            fallback="/"
            className="min-h-12 min-w-12 shrink-0 border border-gray-200 bg-white text-gray-900 hover:bg-gray-50"
          />
          <h1 className="truncate text-xl font-semibold text-gray-900">Créditos</h1>
        </div>
        <div className="hidden flex-col gap-1 lg:flex">
          <h1 className="text-2xl font-semibold text-gray-900">Créditos</h1>
          <p className="text-sm text-gray-600">
            Combustible a crédito Shell y Copec: total general, pendientes y pagados por flete.
          </p>
        </div>
      </header>

      <div className="flex flex-col gap-4 px-4 pb-8 pt-4 lg:gap-6 lg:px-0 lg:pb-0 lg:pt-6">
        {loading ? (
          <LoadingState label="Cargando créditos" />
        ) : loadError.failed ? (
          <LoadErrorState
            title="No pudimos cargar los créditos"
            message={loadError.message}
            retrying={loadError.retrying}
            onRetry={loadError.retry}
          />
        ) : (
          <>
            <CreditsSummaryBox entries={entries} />

            <section
              aria-label="Filtros de créditos"
              className="flex flex-col gap-3 rounded-md border border-gray-200 bg-white p-4 lg:p-5"
            >
              <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
                <div
                  role="group"
                  aria-label="Filtrar créditos por estado"
                  className="flex flex-wrap items-center gap-2"
                >
                  {creditStatusFilters.map((status) => {
                    const selected = filters.status === status
                    return (
                      <button
                        key={status}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => updateFilters({ ...filters, status })}
                        className={cn(
                          'inline-flex min-h-12 shrink-0 items-center justify-center rounded-full px-3 text-xs font-medium transition-colors',
                          selected
                            ? 'bg-blue-600 text-white'
                            : 'border border-gray-300 bg-white text-gray-600 hover:bg-gray-50',
                        )}
                      >
                        {creditStatusFilterLabels[status]}
                      </button>
                    )
                  })}
                </div>

                <div className="grid gap-2 lg:w-72 lg:shrink-0">
                  <label
                    htmlFor="credits-search"
                    className="text-xs leading-none font-medium text-gray-900"
                  >
                    Buscar por guía o flete
                  </label>
                  <InputText
                    id="credits-search"
                    className="h-12 w-full min-w-0"
                    type="search"
                    value={filters.query}
                    placeholder="Guía o flete"
                    onChange={(event) =>
                      updateFilters({ ...filters, query: event.currentTarget.value })
                    }
                  />
                </div>
              </div>
            </section>

            {entries.length === 0 ? (
              <p
                role="status"
                className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-600"
              >
                Todavía no hay créditos registrados.
              </p>
            ) : visibleEntries.length === 0 ? (
              <p
                role="status"
                className="rounded-xl border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-600"
              >
                No hay créditos que coincidan con el filtro.
              </p>
            ) : (
              <>
                <ul className="flex flex-col gap-3">
                  {page.items.map((entry) => (
                    <CreditRow
                      key={entry.id}
                      entry={entry}
                      disabled={settingCredit}
                      pending={
                        (pendingCounts[
                          creditPendingKey(entry.tripId, entry.loadId)
                        ] ?? 0) > 0
                      }
                      onRequestChange={requestChange}
                    />
                  ))}
                </ul>

                {page.pageCount > 1 && (
                  <Paginator
                    totalRecords={page.total}
                    rows={CREDITS_PAGE_SIZE}
                    first={page.page * CREDITS_PAGE_SIZE}
                    onPageChange={(event) => handlePageChange(event.page)}
                    role="group"
                    aria-label="Paginación de créditos"
                    className="mt-2"
                    template={creditsPaginatorTemplate}
                  />
                )}
              </>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={pendingChange !== null}
        title={confirmTitle}
        description={confirmDescription}
        confirmLabel={confirmLabel}
        errorMessage={actionError}
        onConfirm={confirmChange}
        onCancel={cancelChange}
      />
    </section>
  )
}
