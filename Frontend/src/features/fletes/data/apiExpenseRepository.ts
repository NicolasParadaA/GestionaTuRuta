import {
  expenseCategoryForSaveOf,
  expenseConceptForSaveOf,
  normalizeExpenseCategory,
  type Expense,
} from '../domain/expense'
import {
  fetchRead,
  fetchWrite,
  httpRequestError,
  invalidPayloadError,
  readJsonPayload,
  type ApiRequestOptions,
} from '../../../shared/api/http'
import { readBoolean, readFiniteNumber, readList, readText } from './recordReaders'

/**
 * Adapter de gastos contra la API HTTP (`GET /expenses`, `PUT /expenses` y
 * `PUT /trips/:tripId/expenses`, relativos al origen que sirve la app y proxeados por Vite hacia
 * Express).
 *
 * La API devuelve la lista completa ordenada; el parser mantiene la tolerancia de los otros
 * almacenes: un registro sin identidad se descarta y los campos faltantes o inválidos se leen con
 * el mismo valor por defecto que usa la app, para que un payload inesperado no rompa la pantalla.
 */

const expensesEndpoint = '/expenses'
const tripsEndpoint = '/trips'

/** El flete de un gasto de la API; un gasto legado sin flete se conserva con `tripId` vacío. */
const readTripId = (record: Record<string, unknown>): string => {
  const value = record['tripId']
  return typeof value === 'string' && value !== '' ? value : ''
}

/** Un monto finito no negativo, o `null` cuando falta o no es válido. */
const readAmount = (record: Record<string, unknown>): number | null => {
  const amount = readFiniteNumber(record, 'amount')
  return amount !== null && amount >= 0 ? amount : null
}

/** A record from the API as `Expense`, or `null` when it does not have a valid identity. */
export const asExpense = (value: unknown): Expense | null => {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const id = record['id']
  if (typeof id !== 'string' || id === '') return null

  return {
    id,
    tripId: readTripId(record),
    date: readText(record, 'date'),
    concept: readText(record, 'concept'),
    amount: readAmount(record),
    category: normalizeExpenseCategory(record['category']),
    needsReview: readBoolean(record, 'needsReview'),
  }
}

/** Los gastos de la API en su orden guardado; las entradas inválidas se descartan de a una. */
const readExpenses = (value: unknown): Expense[] => readList(value, asExpense)

/** El gasto completo tal como lo guarda `PUT /expenses`, incluido su `tripId`. */
const fullExpensePayload = (expense: Expense) => ({
  id: expense.id,
  tripId: expense.tripId,
  date: expense.date,
  concept: expenseConceptForSaveOf(expense),
  amount: expense.amount,
  category: expenseCategoryForSaveOf(expense),
  needsReview: expense.needsReview,
})

/** El gasto de un flete: la ruta manda y el `tripId` del item no se envía. */
const tripExpensePayload = (expense: Expense) => ({
  id: expense.id,
  date: expense.date,
  concept: expenseConceptForSaveOf(expense),
  amount: expense.amount,
  category: expenseCategoryForSaveOf(expense),
  needsReview: expense.needsReview,
})

/**
 * Lista los gastos guardados en la API, del flete que sean y en el orden guardado. Falla cuando la
 * respuesta no es exitosa o no trae una lista, para que la pantalla decida cómo seguir.
 */
export async function listExpensesFromApi(
  options: ApiRequestOptions = {},
): Promise<Expense[]> {
  const response = await fetchRead(
    expensesEndpoint,
    { headers: { Accept: 'application/json' } },
    options,
  )

  if (!response.ok) {
    throw httpRequestError(
      `Failed to list expenses: GET ${expensesEndpoint} responded ${response.status}`,
      response.status,
    )
  }

  const payload = await readJsonPayload(
    response,
    `Failed to list expenses: GET ${expensesEndpoint} did not return an array`,
  )
  if (!Array.isArray(payload)) {
    throw invalidPayloadError(
      `Failed to list expenses: GET ${expensesEndpoint} did not return an array`,
    )
  }

  return readExpenses(payload)
}

/**
 * Reemplaza en la API los gastos del flete `tripId` por `expenses`, sin tocar los de otros fletes
 * ni los generales. Falla con un mensaje técnico claro ante una respuesta no exitosa.
 */
export async function replaceForTripInApi(
  tripId: string,
  expenses: readonly Expense[],
  options: ApiRequestOptions = {},
): Promise<void> {
  const endpoint = `${tripsEndpoint}/${encodeURIComponent(tripId)}/expenses`
  const response = await fetchWrite(
    endpoint,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ expenses: expenses.map(tripExpensePayload) }),
    },
    options,
  )

  if (!response.ok) {
    throw httpRequestError(
      `Failed to replace trip expenses: PUT ${endpoint} responded ${response.status}`,
      response.status,
    )
  }
}

/**
 * Reemplaza en la API toda la lista de gastos por `expenses` y elimina los ids de `removed`, con
 * el mismo merge por identidad que el resto de la app. Falla con un mensaje técnico claro ante una
 * respuesta no exitosa.
 */
export async function replaceAllExpensesInApi(
  expenses: readonly Expense[],
  removed: readonly string[],
  options: ApiRequestOptions = {},
): Promise<Expense[]> {
  const response = await fetchWrite(
    expensesEndpoint,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        expenses: expenses.map(fullExpensePayload),
        removed: [...removed],
      }),
    },
    options,
  )

  if (!response.ok) {
    throw httpRequestError(
      `Failed to replace expenses: PUT ${expensesEndpoint} responded ${response.status}`,
      response.status,
    )
  }

  const payload = await readJsonPayload(
    response,
    `Failed to replace expenses: PUT ${expensesEndpoint} did not return an array`,
  )
  if (!Array.isArray(payload)) {
    throw invalidPayloadError(
      `Failed to replace expenses: PUT ${expensesEndpoint} did not return an array`,
    )
  }

  return readExpenses(payload)
}
