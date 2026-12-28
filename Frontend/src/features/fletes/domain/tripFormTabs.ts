/** Las cuatro pestañas del editor de fletes, en el orden en que se muestran. */
export type TripFormTabKey = 'data' | 'fuel' | 'expenses' | 'advances'

export const tripFormTabKeys: readonly TripFormTabKey[] = [
  'data',
  'fuel',
  'expenses',
  'advances',
]

export const tripFormTabLabels: Record<TripFormTabKey, string> = {
  data: 'Datos del flete',
  fuel: 'Combustible y odómetro',
  expenses: 'Gastos del flete',
  advances: 'Abonos del flete',
}

export const tripFormTabs = tripFormTabKeys.map((id) => ({
  id,
  label: tripFormTabLabels[id],
}))

export type TripFormFieldTarget = {
  tab: TripFormTabKey
  elementId: string
}

export type TripSaveValidationState = {
  freightInvalid: boolean
  weightInvalid: boolean
  /** Identidades de cargas con litros inválidos, en el orden en que se muestran. */
  fuelLitersInvalidIds: readonly string[]
}

/**
 * Primer campo inválido al guardar: decide la pestaña y el control que recibe el foco. El orden
 * sigue el orden visual del formulario: Datos del flete (valor, luego peso) y después las cargas.
 */
export function firstInvalidTripFieldOf(
  state: TripSaveValidationState,
): TripFormFieldTarget | null {
  if (state.freightInvalid) return { tab: 'data', elementId: 'freightValue' }
  if (state.weightInvalid) return { tab: 'data', elementId: 'weight' }
  const loadId = state.fuelLitersInvalidIds[0]
  if (loadId !== undefined) return { tab: 'fuel', elementId: `${loadId}-liters` }
  return null
}

export type TripFinishValidationState = {
  deliveryDateBlocked: boolean
  freightValueBlocked: boolean
  /** Identidades de cargas cuyo método de pago bloquea el término, en orden de la lista. */
  paymentMethodLoadIds: readonly string[]
}

/**
 * Primer dato faltante que bloquea Terminar: la pestaña responsable y el control asociado. El
 * orden refleja las reglas actuales de término (fecha de entrega, valor del flete, método de pago).
 */
export function firstFinishTripBlockerFieldOf(
  state: TripFinishValidationState,
): TripFormFieldTarget | null {
  if (state.deliveryDateBlocked) return { tab: 'data', elementId: 'deliveryDate' }
  if (state.freightValueBlocked) return { tab: 'data', elementId: 'freightValue' }
  const loadId = state.paymentMethodLoadIds[0]
  if (loadId !== undefined) return { tab: 'fuel', elementId: `${loadId}-payment-method` }
  return null
}
