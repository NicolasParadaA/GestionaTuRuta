import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { newId } from '../../../lib/id'
import { formatMoney } from '../../../lib/number'
import { cn } from '../../../lib/utils'
import { localStorageExpenseRepository } from '../data/localStorageExpenseRepository'
import { localStorageTripRepository } from '../data/localStorageTripRepository'
import type { Advance } from '../domain/advance'
import type { Expense } from '../domain/expense'
import type { FuelLoad } from '../domain/fuelLoad'
import type { Trip } from '../domain/trip'
import { advanceTotalOf, expenseTotalOf, fuelTotalOf } from '../domain/tripMetrics'
import { tripStatusLabels, tripStatusOf, type TripStatus } from '../domain/tripStatus'
import { TripAdvances } from './TripAdvances'
import { TripDataFields } from './TripDataFields'
import { TripExpenses } from './TripExpenses'
import { TripFuel } from './TripFuel'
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
  'inline-flex min-h-12 items-center justify-center rounded-md bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700'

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
 * flete —la lista propia, ya filtrada por su `tripId`—, que no viven dentro del flete desde la
 * Historia 3b. Al guardar, un alta usa una identidad generada **una sola vez** por formulario
 * (`createdId`) y escribe los gastos **primero** y el flete al final: si la segunda escritura
 * falla, reintentar reusa la misma identidad en lugar de duplicar el flete. Un flete existente se
 * guarda con su identidad por `update`, que reemplaza ese flete en vez de agregar otro, y si el
 * `id` ya no está no navega para no perder lo escrito.
 *
 * La fecha del viaje vive en estado de React porque los gastos la proponen y la siguen mientras no
 * tengan fecha propia; los otros ocho campos se leen al enviar junto con abonos y cargas, que
 * también viven en estado para poder crecer y acortarse.
 *
 * Los gastos que se editan son los de la lista nueva y, si la migración no pudo copiarlos —almacén
 * lleno, modo privado—, los heredados que todavía viven dentro del flete: se muestran con sus
 * mismas identidades para que guardar los reescriba en la lista nueva en vez de borrarlos.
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

  const [advances, setAdvances] = useState<Advance[]>(() =>
    trip === null || trip.advances.length === 0 ? [newAdvance()] : [...trip.advances],
  )

  const [fuelLoads, setFuelLoads] = useState<FuelLoad[]>(() =>
    trip === null || trip.fuelLoads.length === 0 ? [newFuelLoad()] : [...trip.fuelLoads],
  )

  /**
   * Los gastos que se están editando: los del flete en la lista nueva y, si la migración no pudo
   * copiarlos —almacén lleno, modo privado—, los heredados que todavía viven dentro del flete.
   *
   * Ese segundo caso evita la pérdida: el editor los muestra como filas propias con sus mismas
   * identidades, así que guardar los vuelve a escribir en la lista nueva en vez de borrarlos.
   */
  const [expenses, setExpenses] = useState<Expense[]>(() => {
    if (savedExpenses.length > 0) return [...savedExpenses]
    if (trip !== null && trip.expenses.length > 0) {
      return trip.expenses.map((expense) => ({ ...expense, tripId: trip.id }))
    }
    return [newExpense()]
  })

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
    setExpandedSections((previous) =>
      previous.includes(key) ? previous : [...previous, key],
    )
  }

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
          <TripExpenses expenses={expenses} onChange={setExpenses} tripDate={date} />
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
        <TripAdvances advances={advances} onChange={setAdvances} tripDate={date} />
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
        onSubmit={(event) => {
          event.preventDefault()

          // Los gastos se escriben por su propio repositorio, y solo los que tienen algo escrito: la
          // fila vacía del formulario se descarta acá, antes de tocar lo guardado.
          const expensesToSave = expenses.filter(hasExpenseContent)

          // Un flete nuevo se anota con una identidad que se genera **una sola vez** por formulario.
          // Si la segunda escritura falla —el almacén lleno, el modo privado—, el flete ya quedó
          // guardado y el formulario sigue a la vista; reintentar con la misma identidad lo
          // actualiza en lugar de dejar un flete duplicado.
          if (trip === null) {
            const id = (createdId.current ??= newId())
            const created = readTrip(event.currentTarget, id, advances, [], fuelLoads)

            // Los gastos **primero** y el flete al final: si la segunda escritura no llega, quedan
            // gastos que apuntan a un flete que no existe antes que un flete sin los gastos que el
            // chofer acababa de anotar. Reintentar reusa la misma identidad y completa la faena.
            localStorageExpenseRepository.replaceForTrip(id, expensesToSave)
            localStorageTripRepository.save(created)
            navigate('/fletes')
            return
          }

          // Una corrección se guarda con la identidad del flete abierto —nunca con una nueva— por
          // `update`, que reemplaza ese flete en vez de agregar otro. Si el `id` ya no está
          // guardado, `update` no escribe nada y esta pantalla no vuelve a la lista: los valores
          // escritos siguen a la vista, en vez de perderse como si se hubieran guardado.
          const edited = readTrip(event.currentTarget, trip.id, advances, trip.expenses, fuelLoads)
          if (!localStorageTripRepository.update(edited)) return

          // Los gastos de este flete se reemplazan por los que quedaron en el formulario; los de los
          // demás fletes y los que no son de ningún viaje no se tocan.
          localStorageExpenseRepository.replaceForTrip(edited.id, expensesToSave)
          navigate('/fletes')
        }}
      >
        <header className="sticky top-0 z-20 flex flex-col gap-2 border-b border-gray-200 bg-white px-4 py-3 lg:static lg:flex-row lg:items-end lg:justify-between lg:gap-4 lg:border-0 lg:bg-transparent lg:px-0 lg:py-0">
          <div className="flex min-w-0 items-center gap-2 lg:flex-1 lg:flex-col lg:items-start lg:gap-1">
            <Link
              to="/fletes"
              aria-label="Volver a Mis fletes"
              className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-900 transition-colors hover:bg-gray-50 lg:hidden"
            >
              <i aria-hidden="true" className="pi pi-arrow-left" />
            </Link>
            <div className="flex min-w-0 flex-1 flex-col gap-2 lg:flex-none lg:gap-1">
              <div className="flex min-w-0 items-center gap-2">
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
              </div>
              <p className="text-sm text-gray-600">{subtitle}</p>
            </div>
          </div>

          <div className="lg:hidden">
            <TripFormTabs editing={editing} />
          </div>

          <div className="hidden items-center lg:flex">
            {hasRecords ? (
              <button type="submit" className={primaryButtonClass}>
                Guardar avance
              </button>
            ) : (
              <TripFormTabs editing={editing} desktop />
            )}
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
                        onClick={() => expandSection(row.key)}
                        className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-md border border-gray-300 px-3 text-xs font-medium text-blue-700 transition-colors hover:bg-gray-50 lg:min-h-10"
                      >
                        {row.action}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {!hasRecords && (
                <button type="submit" className={cn(primaryButtonClass, 'hidden w-full lg:inline-flex')}>
                  Guardar avance
                </button>
              )}
            </aside>
          </div>
        </div>

        <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-200 bg-white px-4 py-3 lg:hidden">
          <button type="submit" className={cn(primaryButtonClass, 'w-full')}>
            Guardar avance
          </button>
        </footer>
      </form>
    </section>
  )
}
