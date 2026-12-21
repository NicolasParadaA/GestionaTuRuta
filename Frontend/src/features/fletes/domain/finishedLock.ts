import type { Expense } from './expense'
import type { Trip } from './trip'

/**
 * Si un flete está bloqueado en solo lectura por estar terminado.
 *
 * Vive en el dominio para que el editor, el modal de gastos y las filas de movimientos apliquen
 * exactamente la misma regla al bloquear la edición.
 */
export const isTripLocked = (
  trip: Pick<Trip, 'finished'> | null | undefined,
): boolean => trip?.finished === true

type TripLockSource = Pick<Trip, 'id' | 'finished'>

/**
 * Si el gasto pertenece a un flete terminado y queda protegido contra edición o eliminación.
 *
 * Un gasto general (`tripId: null`), uno de un flete abierto o uno cuyo flete no está en la lista
 * no queda bloqueado por esta regla.
 */
export const isExpenseLockedByFinishedTrip = (
  expense: Pick<Expense, 'tripId'>,
  trips: readonly TripLockSource[],
): boolean =>
  expense.tripId !== null &&
  trips.some((trip) => trip.id === expense.tripId && isTripLocked(trip))
