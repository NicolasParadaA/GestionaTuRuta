import { useState } from 'react'
import { Spinner } from '../../../shared/ui/LoadingSpinner'
import { formatDecimal, formatMoney, formatWeightInput } from '../../../shared/lib/number'
import { cn } from '../../../shared/lib/utils'
import { useTripEditorCommands } from '../data/useTripEditorCommands'
import type { Advance } from '../domain/advance'
import type { Expense } from '../domain/expense'
import { isTripLocked } from '../domain/finishedLock'
import {
  freightValueOfInput,
  hasFreightValue,
  readFreightValueInput,
  realExpensesOf,
} from '../domain/freightProfit'
import {
  hasFuelPaymentMethod,
  isContentfulFuelLoad,
  type FuelLoad,
} from '../domain/fuelLoad'
import type { Trip } from '../domain/trip'
import { advanceTotalOf, expenseTotalOf, fuelTotalOf } from '../domain/tripMetrics'
import { readWeightInput } from '../domain/tripWeight'
import { hasDeliveryDate, missingTripFieldsOf, tripWarningsOf } from '../domain/tripAlerts'
import { tripStatusLabels, tripStatusOf, type TripStatus } from '../domain/tripStatus'
import { actionMessages } from '../data/actionErrors'
import { BackButton } from '../../../shared/ui/BackButton'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { FletesSectionTabs } from './FletesSectionTabs'
import { TripAdvances } from './TripAdvances'
import { TripDataFields } from './TripDataFields'
import { TripExpenses } from './TripExpenses'
import { TripFuel } from './TripFuel'
import { TripFinishedIndicator } from './TripFinishedIndicator'
import { TripFormSection } from './TripFormSection'
import { TripMissingFieldsAlert } from './TripMissingFieldsAlert'
import { TripProfitBreakdown } from './TripProfitBreakdown'
import { tripStatusBadgeClass } from './display'
import { newAdvance, newExpense, newFuelLoad } from './formDrafts'
import { readTrip, type TextField } from './tripFormModel'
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

const INVALID_WEIGHT_MESSAGE =
  'Escribe el peso como un número, por ejemplo 25,25.'
const NEGATIVE_WEIGHT_MESSAGE = 'El peso no puede ser negativo.'
const INVALID_FREIGHT_VALUE_MESSAGE =
  'Escribe el valor del flete como un número, por ejemplo 1.000.000.'
const NEGATIVE_FREIGHT_VALUE_MESSAGE = 'El valor del flete no puede ser negativo.'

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
 * `tripId`; al guardar se reemplazan en la API los del flete sin tocar los de otros viajes.
 */
export function TripForm({
  trip,
  expenses: savedExpenses,
}: {
  trip: Trip | null
  expenses: readonly Expense[]
}) {
  const editing = trip !== null
  const readOnly = isTripLocked(trip)

  /**
   * La fecha del viaje. Es el único de los nueve campos que vive en estado: los gastos la proponen
   * y la siguen mientras no tengan fecha propia, y eso no se puede resolver desde un `FormData`
   * que todavía no existe. Los otros ocho se leen al enviar.
   */
  const [date, setDate] = useState(trip === null ? '' : trip.date)
  const [deliveryDate, setDeliveryDate] = useState(
    trip === null || trip.deliveryDate === null ? '' : trip.deliveryDate,
  )

  /**
   * El peso se edita en toneladas y se guarda en kilos. El texto inicial se compara al enviar para
   * conservar el valor crudo guardado cuando el chofer no tocó el campo.
   */
  const savedWeightText =
    trip === null || trip.weight === null ? '' : formatWeightInput(trip.weight)
  const [weightText, setWeightText] = useState(savedWeightText)
  const [weightError, setWeightError] = useState<string | null>(null)

  /** Valor del flete en CLP; se valida antes de guardar y se bloquea Terminar si no está guardado. */
  const savedFreightText =
    trip === null || trip.freightValue === null ? '' : formatDecimal(trip.freightValue)
  const [freightValueText, setFreightValueText] = useState(savedFreightText)
  const [freightError, setFreightError] = useState<string | null>(null)

  const { saving, finishing, saveTrip, finishTrip, reopenTrip } = useTripEditorCommands()
  const [statusConfirm, setStatusConfirm] = useState<'finish' | 'reopen' | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const [advances, setAdvances] = useState<Advance[]>(() =>
    trip === null || trip.advances.length === 0 ? [newAdvance()] : [...trip.advances],
  )

  const [fuelLoads, setFuelLoads] = useState<FuelLoad[]>(() =>
    trip === null || trip.fuelLoads.length === 0 ? [newFuelLoad()] : [...trip.fuelLoads],
  )

  /** Errores de litros por carga: con alguno pendiente no se guarda el flete. */
  const [fuelLitersErrors, setFuelLitersErrors] = useState<Record<string, string>>({})

  const reportLitersError = (id: string, message: string | null) => {
    setFuelLitersErrors((previous) => {
      if (message === null) {
        if (!(id in previous)) return previous
        const next = { ...previous }
        delete next[id]
        return next
      }
      if (previous[id] === message) return previous
      return { ...previous, [id]: message }
    })
  }

  /**
   * Los gastos que se están editando: los del flete que devolvió la API, con una fila vacía cuando
   * todavía no tiene ninguno.
   */
  const [expenses, setExpenses] = useState<Expense[]>(() =>
    savedExpenses.length > 0 ? [...savedExpenses] : [newExpense(trip?.id ?? '')],
  )

  const [expandedSections, setExpandedSections] = useState<TripFormSectionKey[]>([])

  const saved = (field: TextField): string => (trip === null ? '' : trip[field])

  const changeWeight = (raw: string) => {
    setWeightText(raw)
    const reading = readWeightInput(raw)
    if (reading.status === 'empty' || reading.status === 'valid') {
      setWeightError(null)
      return
    }
    setWeightError(reading.status === 'negative' ? NEGATIVE_WEIGHT_MESSAGE : INVALID_WEIGHT_MESSAGE)
  }

  const changeFreightValue = (raw: string) => {
    setFreightValueText(raw)
    const reading = readFreightValueInput(raw)
    if (reading.status === 'empty' || reading.status === 'valid') {
      setFreightError(null)
      return
    }
    setFreightError(
      reading.status === 'negative'
        ? NEGATIVE_FREIGHT_VALUE_MESSAGE
        : INVALID_FREIGHT_VALUE_MESSAGE,
    )
  }

  const currentFreightValue = freightValueOfInput(freightValueText)

  const sectionContent = tripFormSectionContentOf({ fuelLoads, expenses, advances })
  const hasRecords = hasAnyTripRecord(sectionContent)
  const stepLabel = tripFormStepLabelOf(sectionContent)
  const status: TripStatus = trip === null ? 'draft' : tripStatusOf(trip)
  const title = editing ? 'Editar flete' : 'Nuevo flete'
  const missingFields =
    trip === null
      ? []
      : missingTripFieldsOf({ deliveryDate, freightValue: currentFreightValue, fuelLoads })
  const warnings = trip === null ? [] : tripWarningsOf({ fuelLoads })

  /** Bloquea Terminar si la fecha de entrega falta o todavía no está guardada en el flete. */
  const deliveryDateBlockMessage = (): string | null => {
    if (!hasDeliveryDate({ deliveryDate })) {
      return actionMessages.finishTripMissingDeliveryDate
    }
    if (trip === null || !hasDeliveryDate(trip) || trip.deliveryDate !== deliveryDate) {
      return 'Guarda el avance con la fecha de entrega antes de terminar el flete.'
    }
    return null
  }

  /** Bloquea Terminar si falta valor del flete o el cambio todavía no está guardado. */
  const freightValueBlockMessage = (): string | null => {
    if (!hasFreightValue(currentFreightValue)) {
      return actionMessages.finishTripMissingFreightValue
    }
    if (
      trip === null ||
      !hasFreightValue(trip.freightValue) ||
      trip.freightValue !== currentFreightValue
    ) {
      return actionMessages.finishTripUnsavedFreightValue
    }
    return null
  }

  /** Bloquea Terminar si alguna carga no tiene método o el cambio aún no se guarda. */
  const fuelLoadsBlockMessage = (): string | null => {
    const currentLoads = fuelLoads.filter(isContentfulFuelLoad)
    if (currentLoads.some((load) => !hasFuelPaymentMethod(load))) {
      return actionMessages.finishTripMissingPaymentMethod
    }
    if (trip === null) return null
    const savedLoads = trip.fuelLoads.filter(isContentfulFuelLoad)
    const matchesSaved =
      currentLoads.length === savedLoads.length &&
      currentLoads.every((load) => {
        const savedLoad = savedLoads.find((candidate) => candidate.id === load.id)
        return (
          savedLoad !== undefined &&
          hasFuelPaymentMethod(savedLoad) &&
          savedLoad.paymentMethod === load.paymentMethod
        )
      })
    return matchesSaved ? null : actionMessages.finishTripUnsavedPaymentMethod
  }

  const finishBlockMessage = (): string | null =>
    deliveryDateBlockMessage() ??
    freightValueBlockMessage() ??
    fuelLoadsBlockMessage()

  const expandSection = (key: TripFormSectionKey) => {
    if (readOnly) return
    setExpandedSections((previous) =>
      previous.includes(key) ? previous : [...previous, key],
    )
  }

  /** Confirma terminar o reabrir: solo cierra el diálogo cuando la API responde bien. */
  const handleConfirmStatus = async () => {
    if (trip === null || statusConfirm === null) return
    setErrorMessage(null)
    const nextFinished = statusConfirm === 'finish'
    if (nextFinished) {
      const blocked = finishBlockMessage()
      if (blocked !== null) {
        setErrorMessage(blocked)
        return
      }
    }
    const result = nextFinished ? await finishTrip(trip.id) : await reopenTrip(trip.id)
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    const updated = result.value
    if (nextFinished) {
      setDate(updated.date)
      setFreightValueText(updated.freightValue === null ? '' : formatDecimal(updated.freightValue))
      setFreightError(null)
      setAdvances(updated.advances.length === 0 ? [newAdvance()] : [...updated.advances])
      setFuelLoads(updated.fuelLoads.length === 0 ? [newFuelLoad()] : [...updated.fuelLoads])
      setExpenses(savedExpenses.length > 0 ? [...savedExpenses] : [newExpense(trip.id)])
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
        disabled={saving || finishing}
        aria-busy={finishing || undefined}
        onClick={() => {
          setErrorMessage(null)
          const blocked = readOnly ? null : finishBlockMessage()
          setStatusConfirm(readOnly ? 'reopen' : 'finish')
          if (blocked !== null) setErrorMessage(blocked)
        }}
      >
        {finishing && <Spinner className="text-base" />}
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
            litersErrors={fuelLitersErrors}
            onLitersErrorChange={reportLitersError}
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
            tripId={trip?.id ?? ''}
            tripDate={deliveryDate}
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
          if (readOnly) return
          setErrorMessage(null)
          if (weightError !== null) {
            setErrorMessage('Revisa el peso: debe ser un número no negativo.')
            return
          }
          if (freightError !== null) {
            setErrorMessage('Revisa el valor del flete: debe ser un número no negativo.')
            return
          }
          if (Object.keys(fuelLitersErrors).length > 0) {
            setErrorMessage('Revisa los litros de las cargas: deben ser números no negativos.')
            return
          }
          const form = event.currentTarget
          const result = await saveTrip({
            trip,
            expenses,
            buildTrip: (id, finished) =>
              readTrip(
                form,
                id,
                advances,
                trip === null ? [] : trip.expenses,
                fuelLoads,
                finished,
                { text: savedWeightText, kilograms: trip?.weight ?? null },
              ),
          })
          if (!result.ok) setErrorMessage(result.error.message)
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
                    tripStatusBadgeClass[status],
                  )}
                >
                  {tripStatusLabels[status]}
                </span>
                {trip !== null && <TripFinishedIndicator finished={trip.finished} />}
              </div>
            </div>
          </div>

          <div className="lg:hidden">
            <FletesSectionTabs />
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
            {renderStatusAction()}
          </div>
        </header>

        {errorMessage !== null && statusConfirm === null && (
          <div
            role="alert"
            className="mx-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 lg:mx-0"
          >
            {errorMessage}
          </div>
        )}

        {trip !== null && (missingFields.length > 0 || warnings.length > 0) && (
          <TripMissingFieldsAlert
            fields={missingFields}
            warnings={warnings}
            className="mx-4 lg:mx-0"
          />
        )}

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
                deliveryDate={deliveryDate}
                onDeliveryDateChange={setDeliveryDate}
                freightValue={freightValueText}
                onFreightValueChange={changeFreightValue}
                freightError={freightError}
                saved={saved}
                weight={weightText}
                onWeightChange={changeWeight}
                weightError={weightError}
                readOnly={readOnly}
              />
              <TripProfitBreakdown
                freightValue={currentFreightValue}
                realExpenses={realExpensesOf(trip?.id ?? '', fuelLoads, expenses)}
                className="mt-3"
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
        errorMessage={errorMessage}
        onConfirm={handleConfirmStatus}
        onCancel={() => {
          setStatusConfirm(null)
          setErrorMessage(null)
        }}
      />
    </section>
  )
}
