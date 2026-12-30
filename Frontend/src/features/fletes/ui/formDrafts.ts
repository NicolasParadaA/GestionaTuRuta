import { newId } from '../../../shared/lib/id'
import type { Advance } from '../domain/advance'
import { defaultExpenseCategory, type Expense } from '../domain/expense'
import type { FuelLoad } from '../domain/fuelLoad'

/** Un abono recién empezado: identidad nueva y los tres datos vacíos. */
export function newAdvance(): Advance {
  return { id: newId(), date: '', concept: '', amount: null }
}

/**
 * Un gasto vacío: la fila que agrega «Agregar otro gasto» o la que un flete sin gastos muestra al
 * abrirse.
 *
 * `tripId` queda vacío hasta que el chofer elige un flete (los gastos generales ya no se admiten).
 * La categoría arranca en `other`, el concepto legado en `''` y `needsReview` en `false`.
 */
export function newExpense(tripId = ''): Expense {
  return {
    id: newId(),
    tripId,
    date: '',
    concept: '',
    amount: null,
    category: defaultExpenseCategory,
    needsReview: false,
  }
}

/** Una carga de combustible recién empezada: identidad nueva y los datos vacíos. */
export function newFuelLoad(): FuelLoad {
  return {
    id: newId(),
    odometer: null,
    liters: null,
    amount: null,
    paymentMethod: null,
    fuelDate: '',
    fuelGuide: '',
    creditPaid: false,
    creditPaidAt: null,
  }
}
