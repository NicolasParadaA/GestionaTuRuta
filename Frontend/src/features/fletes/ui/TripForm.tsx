import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { Spinner } from '../../../components/ui/LoadingSpinner'
import { newId } from '../../../lib/id'
import { formatMoney } from '../../../lib/number'
import { cn } from '../../../lib/utils'
import { replaceForTripInApi } from '../data/apiExpenseRepository'
import { createTripInApi, setTripFinishedInApi, updateTripInApi } from '../data/apiTripRepository'
import { storeTripExpensesInCache, storeTripInCache } from '../data/queries'
import type { Advance } from '../domain/advance'
import type { Expense } from '../domain/expense'
import type { FuelLoad } from '../domain/fuelLoad'
import type { Trip } from '../domain/trip'
import { advanceTotalOf, expenseTotalOf, fuelTotalOf } from '../domain/tripMetrics'
import { tripStatusLabels, tripStatusOf, type TripStatus } from '../domain/tripStatus'
import { BackButton } from './BackButton'
import { ConfirmDialog } from './ConfirmDialog'
import { TripAdvances } from './TripAdvances'
import { TripDataFields } from './TripDataFields'
import { TripExpenses } from './TripExpenses'
import { TripFuel } from './TripFuel'
import { TripFinishedIndicator } from './TripFinishedIndicator'
import { TripFormSection } from './TripFormSection'
import { hasExpenseContent, newAdvance, newExpense, newFuelLoad } from './formDrafts'
import { formatSavedNumber, readTrip, type TextField } from './tripFormModel'
import {
  hasAnyTripRecord,
  tripFormCollapsedRows,
  tripFormSectionContentOf,
  tripFormSectionMeta,
  tripFormStepLabelOf,
  type TripFormSectionKey,
} from './tripFormLayout'

const primaryButtonClass =
  'inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60'

const statusBadgeClass: Record<TripStatus, string> = {
  draft: 'bg-gray-200 text-gray-700',
  in_route: 'bg-blue-50 text-blue-700',
  completed: 'bg-gray-100 text-gray-600',
}

const tabClass = (active: boolean): string =>
  cn(
    'flex min-h-12 items-center justify-center rounded-md px-3 py-2 text-xs font-medium transition-colors',
    active ? 'bg-blue-600 text-white' : 'text-gray-600 hover:text-gray-900',
  )

/** Pestañas locales del formulario: «Nuevo flete» activa en el alta y «Ver mis fletes» al editar. */
function TripFormTabs({
  editing,
  desktop = false,
  className,
}: {
  editing: boolean
  desktop?: boolean
  className?: string
}) {
  return (
    <nav
      aria-label={desktop ? 'Secciones de fletes' : 'Navegación principal'}
      className={cn(
        'grid grid-cols-2 gap-1 rounded-md border border-gray-300 bg-gray-100 p-1',
        className,
      )}
    >
      <Link
        to="/fletes/nuevo"
        aria-current={!editing ? 'page' : undefined}
        className={tabClass(!editing)}
      >
        Nuevo flete
      </Link>
      <Link
        to="/fletes"
        aria-current={editing ? 'page' : undefined}
        className={tabClass(editing)}
      >
        Ver mis fletes
      </Link>
    </nav>
  )
}

/**
 * El formulario del flete (P1a, P1b, P6a): los mismos nueve campos sirven para anotar un flete
 * nuevo y para volver a abrir uno ya guardado.
 *
 * Shell del rediseño (T5): cabecera fija móvil con volver, badge de estado, subtítulo y pestañas
 * locales; acción fija «Guardar avance» en móvil; en escritorio grilla de 12 columnas con Datos
 * a la izquierda y, según haya registros o no, el acordeón colapsado o las tarjetas de secciones.
 * El estado derivado del flete y el rótulo de avance usan los helpers de dominio de T1.
 *
 * `trip` es el flete abierto o `null` en un alta; `expenses` son los gastos guardados de ese
 * flete, ya filtrados por su `tripId`. Al guardar, un alta usa una identidad generada **una sola
 * vez** por formulario (`createdId`), crea el flete en la API y luego guarda sus gastos; si el
 * segundo paso falla, el reintento no vuelve a crear el mismo flete. Un
 * flete existente se guarda con su identidad por `PUT` en la API, que actualiza ese flete en vez
 * de agregar otro, y si la API falla no navega para no perder lo escrito.
 *
 * La fecha del viaje vive en estado de React porque los gastos la proponen y la siguen mientras no
 * tengan fecha propia; los otros ocho campos se leen al enviar junto con abonos y cargas, que
 * también viven en estado para poder crecer y acortarse.
 *
 * Los gastos que se editan son los que la API devolvió para este flete, ya filtrados por su
 * `tripId`; al guardar se reemplazan en la API los del flete sin tocar los generales ni los de
 * otros viajes.
 */
export function TripForm({
  trip,
  expenses: savedExpenses,
}: {
  trip: Trip | null
  expenses: readonly Expense[]
}) {
  const navigate = useNavigate()
  const editing = trip !== null
  const readOnly = trip !== null && trip.finished

  /**
   * La fecha del viaje. Es el único de los nueve campos que vive en estado: los gastos la proponen
   * y la siguen mientras no tengan fecha propia, y eso no se puede resolver desde un `FormData`
   * que todavía no existe. Los otros ocho se leen al enviar.
   */
  const [date, setDate] = useState(trip === null ? '' : trip.date)

  /**
   * La identidad del flete que se está anotando, generada una sola vez por formulario: reintentar
   * después de un fallo de escritura no puede crear un segundo flete.
   */
  const createdId = useRef<string | null>(null)
  const createdTrip = useRef(false)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [statusConfirm, setStatusConfirm] = useState<'finish' | 'reopen' | null>(null)
  const queryClient = useQueryClient()

  const createTrip = useMutation({
    mutationFn: createTripInApi,
    onSuccess: (created) => storeTripInCache(queryClient, created),
  })
  const updateTrip = useMutation({
    mutationFn: updateTripInApi,
    onSuccess: (updated) => storeTripInCache(queryClient, updated),
  })
  const replaceTripExpenses = useMutation({
    mutationFn: ({ tripId, expenses }: { tripId: string; expenses: readonly Expense[] }) =>
      replaceForTripInApi(tripId, expenses),
    onSuccess: (_data, variables) =>
      storeTripExpensesInCache(queryClient, variables.tripId, variables.expenses),
  })
  const setFinished = useMutation({
    mutationFn: ({ tripId, finished }: { tripId: string; finished: boolean }) =>
      setTripFinishedInApi(tripId, finished),
    onSuccess: (updated) => storeTripInCache(queryClient, updated),
  })

  const [advances, setAdvances] = useState<Advance[]>(() =>
    trip === null || trip.advances.length === 0 ? [newAdvance()] : [...trip.advances],
  )

  const [fuelLoads, setFuelLoads] = useState<FuelLoad[]>(() =>
    trip === null || trip.fuelLoads.length === 0 ? [newFuelLoad()] : [...trip.fuelLoads],
  )

  /**
   * Los gastos que se están editando: los del flete que devolvió la API, con una fila vacía cuando
   * todavía no tiene ninguno.
   */
  const [expenses, setExpenses] = useState<Expense[]>(() =>
    savedExpenses.length > 0 ? [...savedExpenses] : [newExpense()],
  )

  const [expandedSections, setExpandedSections] = useState<TripFormSectionKey[]>([])

  const saved = (field: TextField): string => (trip === null ? '' : trip[field])
  const savedWeight = formatSavedNumber(trip?.weight ?? null)

  const sectionContent = tripFormSectionContentOf({ fuelLoads, expenses, advances })
  const hasRecords = hasAnyTripRecord(sectionContent)
  const stepLabel = tripFormStepLabelOf(sectionContent)
  const status: TripStatus = trip === null ? 'draft' : tripStatusOf(trip)
  const title = editing ? 'Editar flete' : 'Nuevo flete'
  const subtitle = 'Escribe lo que tengas a mano. El resto puede esperar.'

  const expandSection = (key: TripFormSectionKey) => {
    if (readOnly) return
    setExpandedSections((previous) =>
      previous.includes(key) ? previous : [...previous, key],
    )
  }

  /** Confirma terminar o reabrir: solo cierra el diálogo cuando la API responde bien. */
  const handleConfirmStatus = async () => {
    if (trip === null || statusConfirm === null) return
    const nextFinished = statusConfirm === 'finish'
    try {
      const updated = await setFinished.mutateAsync({ tripId: trip.id, finished: nextFinished })
      if (nextFinished) {
        setDate(updated.date)
        setAdvances(updated.advances.length === 0 ? [newAdvance()] : [...updated.advances])
        setFuelLoads(updated.fuelLoads.length === 0 ? [newFuelLoad()] : [...updated.fuelLoads])
        setExpenses(savedExpenses.length > 0 ? [...savedExpenses] : [newExpense()])
      }
    } catch (error) {
      console.error('Failed to set trip finished state in API', error)
      return
    }
    setStatusConfirm(null)
  }

  const statusActionClass = (fullWidth: boolean) =>
    cn(
      'inline-flex min-h-12 items-center justify-center gap-2 rounded-md border bg-white px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60',
      readOnly
        ? 'border-blue-300 text-blue-700 hover:bg-blue-50'
        : 'border-red-300 text-red-700 hover:bg-red-50',
      fullWidth && 'w-full',
    )

  const renderStatusAction = (fullWidth = false) =>
    trip === null ? null : (
      <button
        type="button"
        className={statusActionClass(fullWidth)}
        disabled={saving || setFinished.isPending}
        aria-busy={setFinished.isPending || undefined}
        onClick={() => setStatusConfirm(readOnly ? 'reopen' : 'finish')}
      >
        {setFinished.isPending && <Spinner className="text-base" />}
        {readOnly ? 'Reabrir flete' : 'Terminar flete'}
      </button>
    )

  const totalMeta = (amount: number, accent = false) => (
    <span
      className={cn(
        'font-mono text-sm font-medium tabular-nums',
        accent ? 'text-blue-700' : 'text-gray-900',
      )}
    >
      {formatMoney(amount)}
    </span>
  )

  const renderSection = (key: TripFormSectionKey) => {
    const { title: sectionTitle, icon } = tripFormSectionMeta[key]

    if (key === 'fuel') {
      return (
        <TripFormSection
          key={key}
          title={sectionTitle}
          icon={icon}
          meta={totalMeta(fuelTotalOf(fuelLoads))}
        >
          <TripFuel
            savedStartOdometer={trip?.startOdometer ?? null}
            savedEndOdometer={trip?.endOdometer ?? null}
            fuelLoads={fuelLoads}
            onChange={setFuelLoads}
            readOnly={readOnly}
          />
        </TripFormSection>
      )
    }
    if (key === 'expenses') {
      return (
        <TripFormSection
          key={key}
          title={sectionTitle}
          icon={icon}
          meta={totalMeta(expenseTotalOf(expenses))}
        >
          <TripExpenses
            expenses={expenses}
            onChange={setExpenses}
            tripDate={date}
            readOnly={readOnly}
          />
        </TripFormSection>
      )
    }
    return (
      <TripFormSection
        key={key}
        title={sectionTitle}
        icon={icon}
        meta={totalMeta(advanceTotalOf(advances), true)}
      >
        <TripAdvances
          advances={advances}
          onChange={setAdvances}
          tripDate={date}
          readOnly={readOnly}
        />
      </TripFormSection>
    )
  }

  const unexpandedRows = tripFormCollapsedRows.filter(
    (row) => !expandedSections.includes(row.key),
  )

  const sectionVisible = (key: TripFormSectionKey) =>
    hasRecords || expandedSections.includes(key)

  return (
    <section aria-label={title}>
      <form
        className="flex flex-col gap-4 lg:gap-6"
        aria-busy={saving || undefined}
        onSubmit={async (event) => {
          event.preventDefault()
          if (readOnly || savingRef.current) return
          savingRef.current = true
          setSaving(true)

          try {
            // Los gastos se escriben por su propio repositorio, y solo los que tienen algo escrito: la
            // fila vacía del formulario se descarta acá, antes de tocar lo guardado.
            const expensesToSave = expenses.filter(hasExpenseContent)

            // Un flete nuevo se anota con una identidad que se genera **una sola vez** por formulario.
            // Si la API falla, el formulario sigue a la vista con los valores escritos.
            if (trip === null) {
              const id = (createdId.current ??= newId())
              const created = readTrip(event.currentTarget, id, advances, [], fuelLoads, false)

              // Primero se crea el flete en la API; después se guardan sus gastos. Si el alta del
              // flete falla no se navega; si falla el guardado de gastos, el reintento actualiza el
              // flete ya creado con los campos vigentes y repite solo sus gastos.
              try {
                if (createdTrip.current) {
                  await updateTrip.mutateAsync(created)
                } else {
                  await createTrip.mutateAsync(created)
                  createdTrip.current = true
                }
              } catch (error) {
                console.error('Failed to create trip in API', error)
                return
              }
              try {
                await replaceTripExpenses.mutateAsync({
                  tripId: id,
                  expenses: expensesToSave,
                })
              } catch (error) {
                console.error('Failed to save trip expenses in API', error)
                return
              }
              navigate('/fletes', { replace: true })
              return
            }

            // Una corrección se guarda con la identidad del flete abierto —nunca con una nueva— por
            // `PUT` en la API, que actualiza ese flete en vez de agregar otro. Si la actualización
            // falla, esta pantalla no vuelve a la lista: los valores escritos siguen a la vista, en
            // vez de perderse como si se hubieran guardado.
            const edited = readTrip(
              event.currentTarget,
              trip.id,
              advances,
              trip.expenses,
              fuelLoads,
              trip.finished,
            )
            try {
              await updateTrip.mutateAsync(edited)
            } catch (error) {
              console.error('Failed to update trip in API', error)
              return
            }

            // Los gastos de este flete se reemplazan por los que quedaron en el formulario; los de los
            // demás fletes y los que no son de ningún viaje no se tocan.
            try {
              await replaceTripExpenses.mutateAsync({
                tripId: edited.id,
                expenses: expensesToSave,
              })
            } catch (error) {
              console.error('Failed to save trip expenses in API', error)
              return
            }
            navigate('/fletes', { replace: true })
          } finally {
            savingRef.current = false
            setSaving(false)
          }
        }}
      >
        <header className="sticky top-0 z-20 flex flex-col gap-2 border-b border-gray-200 bg-white px-4 py-3 lg:static lg:flex-row lg:items-end lg:justify-between lg:gap-4 lg:border-0 lg:bg-transparent lg:px-0 lg:py-0">
          <div className="flex min-w-0 items-center gap-2 lg:flex-1 lg:flex-col lg:items-start lg:gap-1">
            <BackButton
              label="Volver atrás"
              fallback="/fletes"
              className="min-h-12 min-w-12 shrink-0 border border-gray-200 bg-white text-gray-900 hover:bg-gray-50 lg:hidden"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-2 lg:flex-none lg:gap-1">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h1 className="truncate text-xl font-semibold text-gray-900 lg:text-2xl">
                  {title}
                </h1>
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
                    statusBadgeClass[status],
                  )}
                >
                  {tripStatusLabels[status]}
                </span>
                {trip !== null && <TripFinishedIndicator finished={trip.finished} />}
              </div>
              <p className="text-sm text-gray-600">{subtitle}</p>
            </div>
          </div>

          <div className="lg:hidden">
            <TripFormTabs editing={editing} />
          </div>

          <div className="hidden items-center gap-2 lg:flex">
            {hasRecords && !readOnly && (
              <button
                type="submit"
                className={primaryButtonClass}
                disabled={saving}
                aria-busy={saving || undefined}
              >
                {saving && <Spinner className="text-base" />}
                Guardar avance
              </button>
            )}
            {!hasRecords && <TripFormTabs editing={editing} desktop />}
            {renderStatusAction()}
          </div>
        </header>

        <div className="px-4 pb-28 pt-4 lg:px-0 lg:pb-0 lg:py-0">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start lg:gap-6">
            <TripFormSection
              title="Datos del flete"
              meta={
                <span
                  className={cn(
                    'text-xs font-medium',
                    stepLabel === 'Completado' ? 'text-blue-700' : 'text-gray-500',
                  )}
                >
                  {stepLabel}
                </span>
              }
              className={hasRecords ? 'lg:col-span-6' : 'lg:col-span-7'}
            >
              <TripDataFields
                date={date}
                onDateChange={setDate}
                saved={saved}
                savedWeight={savedWeight}
                readOnly={readOnly}
              />
            </TripFormSection>

            <aside
              className={cn(
                'flex min-w-0 flex-col gap-4',
                hasRecords ? 'lg:col-span-6' : 'lg:col-span-5',
              )}
              aria-label={hasRecords ? 'Registros del flete' : 'Otras secciones por completar'}
            >
              <h2
                className={cn(
                  'text-base font-semibold text-gray-900',
                  hasRecords && 'lg:hidden',
                )}
              >
                {hasRecords ? 'Registros del flete' : 'Por completar cuando puedas'}
              </h2>

              <div
                className={cn(
                  'grid grid-cols-1 gap-4',
                  hasRecords && 'lg:grid-cols-2 lg:items-stretch lg:gap-6',
                )}
              >
                <div className={cn('min-w-0', hasRecords && 'lg:col-span-2')}>
                  {sectionVisible('fuel') && renderSection('fuel')}
                </div>
                <div className="min-w-0">{sectionVisible('expenses') && renderSection('expenses')}</div>
                <div className="min-w-0">{sectionVisible('advances') && renderSection('advances')}</div>
              </div>

              {!hasRecords && unexpandedRows.length > 0 && (
                <div className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white">
                  {unexpandedRows.map((row) => (
                    <div
                      key={row.key}
                      className="flex min-h-16 items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <i
                          aria-hidden="true"
                          className={cn('pi shrink-0 text-blue-700', row.icon)}
                        />
                        <div className="flex min-w-0 flex-col">
                          <span className="text-sm font-semibold text-gray-900">
                            {row.title}
                          </span>
                          <span className="text-xs font-medium text-gray-600">
                            {row.subtitle}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={readOnly}
                        onClick={() => expandSection(row.key)}
                        className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-md border border-gray-300 px-3 text-xs font-medium text-blue-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 lg:min-h-10"
                      >
                        {row.action}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {!hasRecords && !readOnly && (
                <button
                  type="submit"
                  className={cn(primaryButtonClass, 'hidden w-full lg:inline-flex')}
                  disabled={saving}
                  aria-busy={saving || undefined}
                >
                  {saving && <Spinner className="text-base" />}
                  Guardar avance
                </button>
              )}
            </aside>
          </div>
        </div>

        <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white px-4 py-3 lg:hidden">
          <div className="flex flex-col gap-2">
            {renderStatusAction(true)}
            {!readOnly && (
              <button
                type="submit"
                className={cn(primaryButtonClass, 'w-full')}
                disabled={saving}
                aria-busy={saving || undefined}
              >
                {saving && <Spinner className="text-base" />}
                Guardar avance
              </button>
            )}
          </div>
        </footer>
      </form>

      <ConfirmDialog
        open={statusConfirm !== null}
        title={statusConfirm === 'reopen' ? '¿Reabrir este flete?' : '¿Terminar este flete?'}
        description={
          statusConfirm === 'reopen'
            ? 'El flete vuelve a estar editable y podrás corregir sus datos, cargas, gastos y abonos.'
            : 'El flete quedará en solo lectura y no se podrán editar sus datos, cargas, gastos ni abonos hasta reabrirlo.'
        }
        confirmLabel={statusConfirm === 'reopen' ? 'Sí, reabrir flete' : 'Sí, terminar flete'}
        onConfirm={handleConfirmStatus}
        onCancel={() => setStatusConfirm(null)}
      />
    </section>
  )
}
