import { normalizeExpenseCategory, type Expense } from '../domain/expense'
import {
  readBoolean,
  readFiniteNumber,
  readStoredArray,
  readText,
  writeStoredArray,
} from './storedRecords'

/**
 * Serialización de los gastos en su clave propia de `localStorage`.
 *
 * Un almacén de navegador no es un esquema: puede no tener nada, tener lo que escribió una versión
 * anterior o algo que una persona editó a mano. Leer nunca lanza —sin clave, con JSON inválido o
 * con algo que no es una lista, la respuesta es una lista vacía— y las entradas que no tienen forma
 * de gasto se descartan de a una, igual que los fletes y los abonos.
 *
 * La migración de los gastos heredados vive en `expenseMigration`; este archivo solo lee y escribe
 * la lista nueva, sin migrar nada por su cuenta.
 */

/** Clave propia de los gastos, con el mismo prefijo y la misma versión que la de los fletes. */
const storageKey = 'mi-cuaderno-de-ruta.gastos.v1'

/**
 * El flete de un gasto guardado: la identidad, o `null` cuando el gasto no es de ningún viaje.
 *
 * Se lee con la misma tolerancia que los datos de texto: un `tripId` que no es un texto —o que no
 * está, como en el gasto que se guarda por primera vez— se lee como «no es de ningún flete» en vez
 * de romper la lista entera. El texto vacío también es «ninguno»: el dominio usa `null` y un `''`
 * guardado a mano apuntaría a un flete cuya identidad es el vacío, que no existe.
 */
const readTripId = (record: Record<string, unknown>): string | null => {
  const value = record['tripId']
  return typeof value === 'string' && value !== '' ? value : null
}

/** One stored expense as an `Expense`, or `null` when it cannot be one (no identity, not an object). */
const asExpense = (value: unknown): Expense | null => {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const id = record['id']
  if (typeof id !== 'string') return null

  return {
    id,
    tripId: readTripId(record),
    date: readText(record, 'date'),
    concept: readText(record, 'concept'),
    amount: readFiniteNumber(record, 'amount'),
    category: normalizeExpenseCategory(record['category']),
    needsReview: readBoolean(record, 'needsReview'),
  }
}

/** La lista guardada tal como está, sin migrar nada: la migración también lee por acá. */
export const readExpenses = (): Expense[] => readStoredArray(storageKey, asExpense)

/** Reemplaza la lista guardada por `expenses`, tal como llega. */
export const writeExpenses = (expenses: readonly Expense[]): void => {
  writeStoredArray(storageKey, expenses)
}
