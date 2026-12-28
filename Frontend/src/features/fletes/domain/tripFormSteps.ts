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
}

/**
 * Primer campo inválido al guardar: decide el paso y el control que recibe el foco. El orden
 * sigue el orden visual del formulario: Datos del flete (valor, luego peso) y después las cargas.
 */
export function firstInvalidTripFieldOf(
  state: TripSaveValidationState,
): TripFormFieldTarget | null {
  if (state.freightInvalid) return { step: 'data', elementId: 'freightValue' }
  if (state.weightInvalid) return { step: 'data', elementId: 'weight' }
  const loadId = state.fuelLitersInvalidIds[0]
  if (loadId !== undefined) return { step: 'fuel', elementId: `${loadId}-liters` }
  return null
}

export type TripFinishValidationState = {
  deliveryDateBlocked: boolean
  freightValueBlocked: boolean
  /** Identidades de cargas cuyo método de pago bloquea el término, en orden de la lista. */
  paymentMethodLoadIds: readonly string[]
}

/**
 * Primer dato faltante que bloquea Terminar: el paso responsable y el control asociado. El orden
 * refleja las reglas actuales de término (fecha de entrega, valor del flete, método de pago).
 */
export function firstFinishTripBlockerFieldOf(
  state: TripFinishValidationState,
): TripFormFieldTarget | null {
  if (state.deliveryDateBlocked) return { step: 'data', elementId: 'deliveryDate' }
  if (state.freightValueBlocked) return { step: 'data', elementId: 'freightValue' }
  const loadId = state.paymentMethodLoadIds[0]
  if (loadId !== undefined) return { step: 'fuel', elementId: `${loadId}-payment-method` }
  return null
}
