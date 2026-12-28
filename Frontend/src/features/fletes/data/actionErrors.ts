import { RequestError, actionErrorOf, type ActionError } from '../../../shared/api/errors'

/** Textos exactos de los fallos visibles en las pantallas y diálogos de fletes. */
export const actionMessages = {
  saveTrip: 'No pudimos guardar el flete. Tus datos siguen en pantalla; inténtalo de nuevo.',
  saveTripExpenses:
    'El flete quedó guardado, pero no pudimos guardar sus gastos. Inténtalo de nuevo.',
  deleteTrip: 'No pudimos eliminar el flete. Inténtalo de nuevo.',
  restoreTrip: 'No pudimos restaurar el flete. Inténtalo de nuevo.',
  permanentDeleteTrip: 'No pudimos eliminar definitivamente el flete. Inténtalo de nuevo.',
  saveExpense: 'No pudimos guardar el gasto. Tus datos siguen en pantalla; inténtalo de nuevo.',
  deleteExpense: 'No pudimos eliminar el gasto. Inténtalo de nuevo.',
  finishTrip: 'No pudimos terminar el flete. Inténtalo de nuevo.',
  finishTripMissingDeliveryDate:
    'Falta especificar la fecha de entrega para terminar el flete.',
  finishTripMissingFreightValue:
    'Falta especificar el valor del flete para terminar el flete.',
  finishTripUnsavedFreightValue:
    'Guarda el avance con el valor del flete antes de terminar el flete.',
  finishTripMissingPaymentMethod:
    'Falta especificar el método de pago de las cargas para terminar el flete.',
  finishTripUnsavedPaymentMethod:
    'Guarda el avance con el método de pago de las cargas antes de terminar el flete.',
  reopenTrip: 'No pudimos reabrir el flete. Inténtalo de nuevo.',
  lockedExpense:
    'Este gasto pertenece a un flete terminado. Reabre el flete para editarlo o eliminarlo.',
} as const

/** Error bloqueado por un flete terminado, con la explicación accionable compartida. */
export const lockedActionError = (): ActionError => ({
  kind: 'locked',
  message: actionMessages.lockedExpense,
})

/**
 * En «Mis gastos» un 409 de la API significa que el gasto pertenece a un flete terminado; se
 * muestra la explicación para reabrirlo en vez de un mensaje genérico.
 */
export function expenseActionErrorOf(error: unknown, baseMessage: string): ActionError {
  if (error instanceof RequestError && error.kind === 'http' && error.status === 409) {
    return lockedActionError()
  }
  return actionErrorOf(error, baseMessage)
}
