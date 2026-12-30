/** Los cuatro pasos del editor de fletes, en el orden en que se muestran. */
export type TripFormStepKey = 'data' | 'fuel' | 'expenses' | 'advances'

export const tripFormStepKeys: readonly TripFormStepKey[] = [
  'data',
  'fuel',
  'expenses',
  'advances',
]

export const tripFormStepLabels: Record<TripFormStepKey, string> = {
  data: 'Datos del flete',
  fuel: 'Combustible y odómetro',
  expenses: 'Gastos del flete',
  advances: 'Abonos del flete',
}

export const tripFormSteps = tripFormStepKeys.map((id) => ({
  id,
  label: tripFormStepLabels[id],
}))

export type TripFormFieldTarget = {
  step: TripFormStepKey
  elementId: string
}

export type TripSaveValidationState = {
  freightInvalid: boolean
  weightInvalid: boolean
  /** Identidades de cargas con litros inválidos, en el orden en que se muestran. */
  fuelLitersInvalidIds: readonly string[]
  /** Identidades de cargas con fecha de carga vacía, inválida o futura. */
  fuelDateInvalidIds?: readonly string[]
  /** Identidades de cargas con número de guía vacío, largo inválido o no textual. */
  fuelGuideInvalidIds?: readonly string[]
  /** Identidades de cargas con guía repetida dentro del flete. */
  fuelGuideDuplicateIds?: readonly string[]
  /** Identidades de gastos con contenido sin categoría real. */
  expenseCategoryInvalidIds?: readonly string[]
  /** Identidades de gastos «Otros» sin descripción válida. */
  otherDescriptionExpenseIds?: readonly string[]
  /** Identidades de abonos con contenido sin categoría real. */
  advanceCategoryInvalidIds?: readonly string[]
  /** Identidades de abonos «Otros» sin descripción válida. */
  otherDescriptionAdvanceIds?: readonly string[]
}

/**
 * Primer campo inválido al guardar: decide el paso y el control que recibe el foco. El orden
 * sigue el orden visual del formulario: Datos del flete (valor, luego peso), después las cargas
 * (litros, fecha, guía y duplicados), luego gastos (categoría y descripción «Otros») y finalmente
 * abonos (categoría y descripción «Otros»).
 */
export function firstInvalidTripFieldOf(
  state: TripSaveValidationState,
): TripFormFieldTarget | null {
  if (state.freightInvalid) return { step: 'data', elementId: 'freightValue' }
  if (state.weightInvalid) return { step: 'data', elementId: 'weight' }
  const loadId = state.fuelLitersInvalidIds[0]
  if (loadId !== undefined) return { step: 'fuel', elementId: `${loadId}-liters` }
  const fuelDateId = state.fuelDateInvalidIds?.[0]
  if (fuelDateId !== undefined) return { step: 'fuel', elementId: `${fuelDateId}-fuel-date` }
  const fuelGuideId = state.fuelGuideInvalidIds?.[0]
  if (fuelGuideId !== undefined) return { step: 'fuel', elementId: `${fuelGuideId}-fuel-guide` }
  const duplicateGuideId = state.fuelGuideDuplicateIds?.[0]
  if (duplicateGuideId !== undefined) {
    return { step: 'fuel', elementId: `${duplicateGuideId}-fuel-guide` }
  }
  const expenseCategoryId = state.expenseCategoryInvalidIds?.[0]
  if (expenseCategoryId !== undefined) {
    return { step: 'expenses', elementId: `${expenseCategoryId}-category` }
  }
  const otherExpenseId = state.otherDescriptionExpenseIds?.[0]
  if (otherExpenseId !== undefined) {
    return { step: 'expenses', elementId: `${otherExpenseId}-concept` }
  }
  const advanceCategoryId = state.advanceCategoryInvalidIds?.[0]
  if (advanceCategoryId !== undefined) {
    return { step: 'advances', elementId: `${advanceCategoryId}-category` }
  }
  const otherAdvanceId = state.otherDescriptionAdvanceIds?.[0]
  if (otherAdvanceId !== undefined) {
    return { step: 'advances', elementId: `${otherAdvanceId}-concept` }
  }
  return null
}

export type TripFinishValidationState = {
  deliveryDateBlocked: boolean
  freightValueBlocked: boolean
  /** Identidades de cargas cuyo método de pago bloquea el término, en orden de la lista. */
  paymentMethodLoadIds: readonly string[]
  /** Identidades de cargas cuya fecha de carga bloquea el término. */
  fuelDateBlockedIds?: readonly string[]
  /** Identidades de cargas cuya guía (faltante o duplicada) bloquea el término. */
  fuelGuideBlockedIds?: readonly string[]
}

/**
 * Primer dato faltante que bloquea Terminar: el paso responsable y el control asociado. El orden
 * refleja las reglas actuales de término (fecha de entrega, valor del flete, método y datos de la
 * carga).
 */
export function firstFinishTripBlockerFieldOf(
  state: TripFinishValidationState,
): TripFormFieldTarget | null {
  if (state.deliveryDateBlocked) return { step: 'data', elementId: 'deliveryDate' }
  if (state.freightValueBlocked) return { step: 'data', elementId: 'freightValue' }
  const loadId = state.paymentMethodLoadIds[0]
  if (loadId !== undefined) return { step: 'fuel', elementId: `${loadId}-payment-method` }
  const fuelDateId = state.fuelDateBlockedIds?.[0]
  if (fuelDateId !== undefined) return { step: 'fuel', elementId: `${fuelDateId}-fuel-date` }
  const fuelGuideId = state.fuelGuideBlockedIds?.[0]
  if (fuelGuideId !== undefined) return { step: 'fuel', elementId: `${fuelGuideId}-fuel-guide` }
  return null
}
