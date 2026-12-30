import { useEffect, useRef, useState } from 'react'
import { Spinner } from '../../../shared/ui/LoadingSpinner'
import { formatDecimal, formatMoney, formatWeightInput } from '../../../shared/lib/number'
import { cn } from '../../../shared/lib/utils'
import { useTripEditorCommands } from '../data/useTripEditorCommands'
import { usePendingCountsByEntity } from '../data/offlinePending'
import {
  creditPendingKey,
  expensePendingKey,
  tripPendingKey,
} from '../data/offlineService'
import {
  advanceCategoryErrorOf,
  advanceCategoryRequiredMessage,
  invalidAdvanceCategoryIdsOf,
  invalidOtherAdvanceDescriptionIdsOf,
  otherAdvanceDescriptionErrorOf,
  otherAdvanceDescriptionRequiredMessage,
  type Advance,
} from '../domain/advance'
import {
  expenseCategoryErrorOf,
  expenseCategoryRequiredMessage,
  invalidExpenseCategoryIdsOf,
  invalidOtherExpenseDescriptionIdsOf,
  isContentfulExpense,
  otherExpenseDescriptionErrorOf,
  otherExpenseDescriptionRequiredMessage,
  type Expense,
} from '../domain/expense'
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
import {
  firstFinishTripBlockerFieldOf,
  firstInvalidTripFieldOf,
  tripFormSteps,
  type TripFormStepKey,
} from '../domain/tripFormSteps'
import { tripStatusLabels, tripStatusOf, type TripStatus } from '../domain/tripStatus'
import { actionMessages } from '../data/actionErrors'
import { BackButton } from '../../../shared/ui/BackButton'
import { ConfirmDialog } from '../../../shared/ui/ConfirmDialog'
import { StepSlider } from '../../../shared/ui/StepSlider'
import { TripAdvances } from './TripAdvances'
import { TripDataFields } from './TripDataFields'
import { TripExpenses } from './TripExpenses'
import { TripFuel } from './TripFuel'
import { TripFinishedIndicator } from './TripFinishedIndicator'
import { PendingSyncBadge } from './PendingSyncBadge'
import { TripFormSection } from './TripFormSection'
import { TripMissingFieldsAlert } from './TripMissingFieldsAlert'
import { TripProfitBreakdown } from './TripProfitBreakdown'
import { tripStatusBadgeClass } from './display'
import { newAdvance, newExpense, newFuelLoad } from './formDrafts'
import {
  duplicateFuelGuideMessage,
  fuelDateErrorMessageOf,
  fuelGuideErrorMessageOf,
  fuelLoadValidationOf,
} from './fuelValidation'
import { readTrip, type TextField } from './tripFormModel'
import {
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
 * Shell del rediseño (T15, S1): cabecera fija móvil con volver y badge de estado; slider
 * horizontal por pasos con «Datos del flete», «Combustible y odómetro», «Gastos del flete» y
 * «Abonos del flete», un solo panel visible y todos los paneles montados; acciones persistentes
 * de guardado y término en la cabecera de escritorio y en el pie fijo móvil. El estado derivado
 * del flete y el rótulo de avance usan los helpers de dominio de T1.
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
  const pendingCounts = usePendingCountsByEntity()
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
  const fuelValidation = fuelLoadValidationOf(fuelLoads)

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

  const tripPending =
    trip !== null && (pendingCounts[tripPendingKey(trip.id)] ?? 0) > 0
  const pendingExpenseIds = new Set(
    expenses
      .filter(
        (expense) =>
          (pendingCounts[expensePendingKey(expense.id)] ?? 0) > 0,
      )
      .map((expense) => expense.id),
  )
  const pendingLoadIds = new Set(
    trip === null
      ? []
      : fuelLoads
          .filter(
            (load) =>
              (pendingCounts[creditPendingKey(trip.id, load.id)] ?? 0) > 0,
          )
          .map((load) => load.id),
  )

  const [activeStep, setActiveStep] = useState<TripFormStepKey>('data')
  const [focusRequest, setFocusRequest] = useState(0)
  const focusTargetRef = useRef<string | null>(null)
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (focusRequest === 0) return
    const targetId = focusTargetRef.current
    focusTargetRef.current = null
    if (targetId === null) return
    const element = document.getElementById(targetId)
    if (element instanceof HTMLElement) element.focus()
  }, [focusRequest, activeStep])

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

  const fuelGuideBlockedIds = (): string[] => {
    const blocked = new Set([
      ...fuelValidation.fuelGuideInvalidIds,
      ...fuelValidation.fuelGuideDuplicateIds,
    ])
    return fuelLoads.filter((load) => blocked.has(load.id)).map((load) => load.id)
  }

  const fuelDateBlockMessage = (): string | null => {
    const id = fuelValidation.fuelDateInvalidIds[0]
    if (id === undefined) return null
    const load = fuelLoads.find((candidate) => candidate.id === id)
    const empty = (load?.fuelDate ?? '').trim() === ''
    return empty
      ? 'Falta completar la fecha de carga de las cargas para terminar el flete.'
      : 'Fecha inválida: la fecha de carga debe ser una fecha real y no futura para terminar el flete.'
  }

  const fuelGuideBlockMessage = (): string | null => {
    const id = fuelGuideBlockedIds()[0]
    if (id === undefined) return null
    const invalidGuide = fuelValidation.fuelGuideInvalidIds.includes(id)
    if (!invalidGuide && fuelValidation.fuelGuideDuplicateIds.includes(id)) {
      return duplicateFuelGuideMessage
    }
    const load = fuelLoads.find((candidate) => candidate.id === id)
    const empty = (load?.fuelGuide ?? '').trim() === ''
    return empty
      ? 'Falta completar el número de guía de las cargas para terminar el flete.'
      : 'Máximo 40 caracteres: revisa el número de guía de las cargas para terminar el flete.'
  }

  const finishBlockMessage = (): string | null =>
    deliveryDateBlockMessage() ??
    freightValueBlockMessage() ??
    fuelLoadsBlockMessage() ??
    fuelDateBlockMessage() ??
    fuelGuideBlockMessage()

  const finishBlockerTarget = () => {
    const currentLoads = fuelLoads.filter(isContentfulFuelLoad)
    const missingMethodIds = currentLoads
      .filter((load) => !hasFuelPaymentMethod(load))
      .map((load) => load.id)
    const savedLoads = trip === null ? [] : trip.fuelLoads.filter(isContentfulFuelLoad)
    const unsavedMethodIds =
      trip === null
        ? []
        : currentLoads
            .filter((load) => {
              const savedLoad = savedLoads.find((candidate) => candidate.id === load.id)
              return (
                savedLoad === undefined ||
                !hasFuelPaymentMethod(savedLoad) ||
                savedLoad.paymentMethod !== load.paymentMethod
              )
            })
            .map((load) => load.id)
    return firstFinishTripBlockerFieldOf({
      deliveryDateBlocked: deliveryDateBlockMessage() !== null,
      freightValueBlocked: freightValueBlockMessage() !== null,
      paymentMethodLoadIds: [
        ...missingMethodIds,
        ...unsavedMethodIds.filter((id) => !missingMethodIds.includes(id)),
      ],
      fuelDateBlockedIds: fuelValidation.fuelDateInvalidIds,
      fuelGuideBlockedIds: fuelGuideBlockedIds(),
    })
  }

  /** Validación del formulario, compartida por guardar y terminar. */
  const invalidFormFeedback = () => {
    const contentfulExpenses = expenses.filter(
      (expense) =>
        isContentfulExpense(expense) ||
        savedExpenses.some((saved) => saved.id === expense.id),
    )
    const expenseCategoryInvalidIds = invalidExpenseCategoryIdsOf(contentfulExpenses)
    const otherDescriptionExpenseIds =
      invalidOtherExpenseDescriptionIdsOf(contentfulExpenses)
    const advanceCategoryInvalidIds = invalidAdvanceCategoryIdsOf(advances)
    const otherDescriptionAdvanceIds = invalidOtherAdvanceDescriptionIdsOf(advances)
    const target = firstInvalidTripFieldOf({
      freightInvalid: freightError !== null,
      weightInvalid: weightError !== null,
      fuelLitersInvalidIds: fuelLoads
        .filter((load) => fuelLitersErrors[load.id] !== undefined)
        .map((load) => load.id),
      fuelDateInvalidIds: fuelValidation.fuelDateInvalidIds,
      fuelGuideInvalidIds: fuelValidation.fuelGuideInvalidIds,
      fuelGuideDuplicateIds: fuelValidation.fuelGuideDuplicateIds,
      expenseCategoryInvalidIds,
      otherDescriptionExpenseIds,
      advanceCategoryInvalidIds,
      otherDescriptionAdvanceIds,
    })
    if (target === null) return null

    let message: string
    if (target.elementId === 'freightValue') {
      message = 'Revisa el valor del flete: debe ser un número no negativo.'
    } else if (target.elementId === 'weight') {
      message = 'Revisa el peso: debe ser un número no negativo.'
    } else if (target.elementId.endsWith('-liters')) {
      message = 'Revisa los litros de las cargas: deben ser números no negativos.'
    } else if (target.elementId.endsWith('-fuel-date')) {
      const load = fuelLoads.find((candidate) => `${candidate.id}-fuel-date` === target.elementId)
      message = fuelDateErrorMessageOf(load) ?? 'Revisa la fecha de carga.'
    } else if (target.elementId.endsWith('-fuel-guide')) {
      const load = fuelLoads.find(
        (candidate) => `${candidate.id}-fuel-guide` === target.elementId,
      )
      const isDuplicate = fuelValidation.fuelGuideDuplicateIds.some(
        (id) => `${id}-fuel-guide` === target.elementId,
      )
      const isInvalidLength = fuelValidation.fuelGuideInvalidIds.some(
        (id) => `${id}-fuel-guide` === target.elementId,
      )
      message =
        isDuplicate && !isInvalidLength
          ? duplicateFuelGuideMessage
          : (fuelGuideErrorMessageOf(load) ?? 'Revisa el número de guía.')
    } else if (target.elementId.endsWith('-category')) {
      if (target.step === 'advances') {
        const advance = advances.find(
          (candidate) => `${candidate.id}-category` === target.elementId,
        )
        message =
          advance === undefined
            ? advanceCategoryRequiredMessage
            : (advanceCategoryErrorOf(advance) ?? advanceCategoryRequiredMessage)
      } else {
        const expense = expenses.find(
          (candidate) => `${candidate.id}-category` === target.elementId,
        )
        message =
          expense === undefined
            ? expenseCategoryRequiredMessage
            : (expenseCategoryErrorOf(expense) ?? expenseCategoryRequiredMessage)
      }
    } else if (target.step === 'advances') {
      const advance = advances.find(
        (candidate) => `${candidate.id}-concept` === target.elementId,
      )
      message =
        advance === undefined
          ? otherAdvanceDescriptionRequiredMessage
          : (otherAdvanceDescriptionErrorOf(advance) ??
            otherAdvanceDescriptionRequiredMessage)
    } else {
      const expense = expenses.find(
        (candidate) => `${candidate.id}-concept` === target.elementId,
      )
      message =
        expense === undefined
          ? otherExpenseDescriptionRequiredMessage
          : (otherExpenseDescriptionErrorOf(expense) ?? otherExpenseDescriptionRequiredMessage)
    }
    return { target, message }
  }

  const focusInvalidField = (feedback: NonNullable<ReturnType<typeof invalidFormFeedback>>) => {
    setActiveStep(feedback.target.step)
    focusTargetRef.current = feedback.target.elementId
    setFocusRequest((previous) => previous + 1)
    setErrorMessage(feedback.message)
  }

  const syncFormFromTrip = (updated: Trip) => {
    setDate(updated.date)
    setDeliveryDate(updated.deliveryDate ?? '')
    setWeightText(updated.weight === null ? '' : formatWeightInput(updated.weight))
    setWeightError(null)
    setFreightValueText(updated.freightValue === null ? '' : formatDecimal(updated.freightValue))
    setFreightError(null)
    setAdvances(updated.advances.length === 0 ? [newAdvance()] : [...updated.advances])
    setFuelLoads(updated.fuelLoads.length === 0 ? [newFuelLoad()] : [...updated.fuelLoads])
    const persistedExpenses = expenses.filter(isContentfulExpense)
    setExpenses(persistedExpenses.length > 0 ? persistedExpenses : [newExpense(updated.id)])
  }

  /** Confirma terminar o reabrir: solo cierra el diálogo cuando la API responde bien. */
  const handleConfirmStatus = async () => {
    if (trip === null || statusConfirm === null) return
    setErrorMessage(null)
    const nextFinished = statusConfirm === 'finish'
    if (nextFinished) {
      const blocked = finishBlockMessage()
      if (blocked !== null) {
        const target = finishBlockerTarget()
        if (target !== null) setActiveStep(target.step)
        setErrorMessage(blocked)
        return
      }
      const invalid = invalidFormFeedback()
      if (invalid !== null) {
        focusInvalidField(invalid)
        return
      }
      const form = formRef.current
      if (form === null) return
      const savedResult = await saveTrip({
        trip,
        expenses,
        navigateAfterSave: false,
        buildTrip: (id, finished) =>
          readTrip(form, id, advances, trip.expenses, fuelLoads, finished, {
            text: savedWeightText,
            kilograms: trip.weight,
          }),
      })
      if (!savedResult.ok) {
        setErrorMessage(savedResult.error.message)
        return
      }
    }
    const result = nextFinished ? await finishTrip(trip.id) : await reopenTrip(trip.id)
    if (!result.ok) {
      setErrorMessage(result.error.message)
      return
    }
    syncFormFromTrip(result.value)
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
          pending={tripPending || pendingLoadIds.size > 0}
        >
          <TripFuel
            savedStartOdometer={trip?.startOdometer ?? null}
            savedEndOdometer={trip?.endOdometer ?? null}
            fuelLoads={fuelLoads}
            onChange={setFuelLoads}
            readOnly={readOnly}
            litersErrors={fuelLitersErrors}
            onLitersErrorChange={reportLitersError}
            fuelErrors={fuelValidation.rowErrors}
            pendingLoadIds={pendingLoadIds}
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
          pending={tripPending || pendingExpenseIds.size > 0}
        >
          <TripExpenses
            expenses={expenses}
            onChange={setExpenses}
            tripId={trip?.id ?? ''}
            tripDate={deliveryDate}
            pendingExpenseIds={pendingExpenseIds}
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

  return (
    <section aria-label={title}>
      <form
        ref={formRef}
        noValidate
        className="flex flex-col gap-4 lg:gap-6"
        aria-busy={saving || undefined}
        onSubmit={async (event) => {
          event.preventDefault()
          if (readOnly) return
          setErrorMessage(null)
          const invalid = invalidFormFeedback()
          if (invalid !== null) {
            focusInvalidField(invalid)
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
              fallback={trip !== null && trip.finished ? '/fletes/terminados' : '/fletes'}
              className="min-h-12 min-w-12 shrink-0 border border-gray-200 bg-white text-gray-900 hover:bg-gray-50"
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
                {tripPending && <PendingSyncBadge />}
              </div>
            </div>
          </div>

          <div className="hidden items-center gap-2 lg:flex">
            {!readOnly && (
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
          <StepSlider
            items={tripFormSteps}
            activeId={activeStep}
            onChange={setActiveStep}
            ariaLabel="Secciones del flete"
            idPrefix="trip-editor"
            renderPanel={(step) => {
              const stepId = step.id
              if (stepId === 'data') {
                return (
                  <TripFormSection
                    title="Datos del flete"
                    pending={tripPending}
                    meta={
                      stepLabel === 'Completado' ? (
                        <span className="text-xs font-medium text-blue-700">{stepLabel}</span>
                      ) : undefined
                    }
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
                )
              }
              return renderSection(stepId)
            }}
          />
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
