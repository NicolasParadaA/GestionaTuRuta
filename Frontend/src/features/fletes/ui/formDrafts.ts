import { newId } from '../../../lib/id'
import { isContentfulAdvance, type Advance } from '../domain/advance'
import {
  defaultExpenseCategory,
  isContentfulExpense,
  type Expense,
} from '../domain/expense'
import { isContentfulFuelLoad, type FuelLoad } from '../domain/fuelLoad'

/** Un abono recién empezado: identidad nueva y los tres datos vacíos. */
export function newAdvance(): Advance {
  return { id: newId(), date: '', concept: '', amount: null }
}

/**
 * Un gasto vacío: la fila que agrega «Agregar otro gasto» o la que un flete sin gastos muestra al
 * abrirse.
 *
 * `tripId` en `null` y la fecha vacía a propósito: un gasto general nace sin flete y sin fecha, y
 * las dos cosas las elige el chofer. El flete que se le asigne después lo hace seguir la fecha de
 * ese viaje, igual que en el editor del flete, mientras no le escriba una propia.
 *
 * La categoría arranca en `other` y `needsReview` en `false`, los mismos defaults de un gasto legado.
 */
export function newExpense(): Expense {
  return {
    id: newId(),
    tripId: null,
    date: '',
    concept: '',
    amount: null,
    category: defaultExpenseCategory,
    needsReview: false,
  }
}

/** Si el abono tiene algo escrito; una fila entera vacía se descarta al guardar. */
export const hasAdvanceContent = (advance: Advance): boolean => isContentfulAdvance(advance)

/**
 * Si el gasto tiene algo escrito.
 *
 * Una fila entera vacía se descarta al guardar, igual que en el editor del flete: la fila que se
 * agregó y quedó en blanco no puede guardarse como un gasto «por completar» que nadie anotó. Elegir
 * un flete sin escribir nada tampoco alcanza: el gasto es su fecha, su concepto y su monto.
 *
 * Se mira la fecha escrita y no la que el gasto hereda de su flete: una fila a la que solo se le
 * eligió el flete sigue sin tener nada anotado, así que no se guarda.
 */
export const hasExpenseContent = (expense: Expense): boolean => isContentfulExpense(expense)

/** Una carga de combustible recién empezada: identidad nueva y los tres datos vacíos. */
export function newFuelLoad(): FuelLoad {
  return { id: newId(), odometer: null, liters: null, amount: null }
}

/** Si la carga tiene algo escrito; una fila entera vacía se descarta al guardar. */
export const hasFuelLoadContent = (load: FuelLoad): boolean => isContentfulFuelLoad(load)
