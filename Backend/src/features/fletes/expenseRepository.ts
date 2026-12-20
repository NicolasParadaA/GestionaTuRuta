import { and, asc, eq, inArray, isNull, max, ne, or, sql } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import type { ExpenseCategory, ExpenseInput, TripExpenseInput } from './expenseInput.js'
import { expenses } from './expenseSchema.js'
import { TripFinishedError } from './tripRepository.js'
import { trips } from './tripSchema.js'

/** Un gasto tal como lo expone la API, sin `position`. */
export type ExpenseRecord = {
  id: string
  tripId: string | null
  date: string
  concept: string
  amount: number | null
  category: ExpenseCategory
  needsReview: boolean
}

type ExpenseRow = typeof expenses.$inferSelect

export class ExpenseTripConflictError extends Error {
  constructor(readonly expenseId: string) {
    super(`Expense ${expenseId} belongs to another trip`)
    this.name = 'ExpenseTripConflictError'
  }
}

type ExpenseTransaction = Parameters<
  Parameters<PostgresJsDatabase['transaction']>[0]
>[0]

function toExpense(row: ExpenseRow): ExpenseRecord {
  return {
    id: row.id,
    tripId: row.tripId,
    date: row.date,
    concept: row.concept,
    amount: row.amount,
    category: row.category,
    needsReview: row.needsReview,
  }
}

function normalizeExpense(expense: ExpenseInput | TripExpenseInput, tripId: string | null): ExpenseRecord {
  return {
    id: expense.id,
    tripId,
    date: expense.date,
    concept: expense.concept,
    amount: expense.amount,
    category: expense.category,
    needsReview: expense.needsReview,
  }
}

async function readOrderedExpenses(
  database: Pick<PostgresJsDatabase, 'select'>,
): Promise<ExpenseRecord[]> {
  const rows = await database.select().from(expenses).orderBy(asc(expenses.position))

  return rows.map(toExpense)
}

async function lockExpenseWrites(transaction: ExpenseTransaction): Promise<void> {
  await transaction.execute(
    sql`select pg_advisory_xact_lock(hashtext('mi-cuaderno-de-ruta.expenses'))`,
  )
}

async function assertTripsNotFinished(
  transaction: ExpenseTransaction,
  tripIds: readonly (string | null)[],
): Promise<void> {
  const ids = [
    ...new Set(tripIds.filter((tripId): tripId is string => tripId !== null)),
  ]

  if (ids.length === 0) return

  const rows = await transaction
    .select({ id: trips.id, finished: trips.finished })
    .from(trips)
    .where(inArray(trips.id, ids))
    .orderBy(asc(trips.id))
    .for('update')

  if (rows.some((row) => row.finished)) throw new TripFinishedError()
}

async function rewriteExpenses(
  transaction: ExpenseTransaction,
  records: ExpenseRecord[],
): Promise<ExpenseRecord[]> {
  await transaction.delete(expenses)

  if (records.length === 0) return []

  const rows = await transaction
    .insert(expenses)
    .values(records.map((expense, position) => ({ ...expense, position })))
    .returning()

  return rows
    .sort((a, b) => a.position - b.position)
    .map(toExpense)
}

/** Lista todos los gastos en el orden guardado por `position`. */
export async function listExpenses(database: PostgresJsDatabase): Promise<ExpenseRecord[]> {
  return readOrderedExpenses(database)
}

/**
 * Guarda la lista completa: parte de lo existente, quita `removed`, reemplaza por id
 * conservando la posición y agrega al final los ids nuevos.
 */
export async function replaceAllExpenses(
  database: PostgresJsDatabase,
  incoming: readonly ExpenseInput[],
  removed: readonly string[] = [],
): Promise<ExpenseRecord[]> {
  return database.transaction(async (transaction) => {
    await lockExpenseWrites(transaction)
    const existing = await readOrderedExpenses(transaction)
    const existingById = new Map(existing.map((expense) => [expense.id, expense]))
    const touchedTripIds: (string | null)[] = []

    for (const removedId of removed) {
      const existingExpense = existingById.get(removedId)
      if (existingExpense !== undefined) touchedTripIds.push(existingExpense.tripId)
    }

    for (const expense of incoming) {
      const existingExpense = existingById.get(expense.id)
      if (existingExpense !== undefined) touchedTripIds.push(existingExpense.tripId)
      touchedTripIds.push(expense.tripId)
    }

    await assertTripsNotFinished(transaction, touchedTripIds)

    const removedIds = new Set(removed)
    const byId = new Map<string, ExpenseRecord>()

    for (const existingExpense of existing) {
      if (!removedIds.has(existingExpense.id)) byId.set(existingExpense.id, existingExpense)
    }

    for (const expense of incoming) {
      byId.set(expense.id, normalizeExpense(expense, expense.tripId))
    }

    return rewriteExpenses(transaction, [...byId.values()])
  })
}

/**
 * Reemplaza los gastos del flete `tripId`: quita solo los de ese flete, conserva el
 * orden de los demás y aplica los entrantes con `tripId` forzado a la ruta.
 */
export async function replaceForTripExpenses(
  database: PostgresJsDatabase,
  tripId: string,
  incoming: readonly TripExpenseInput[],
): Promise<ExpenseRecord[]> {
  return database.transaction(async (transaction) => {
    await lockExpenseWrites(transaction)

    const [trip] = await transaction
      .select({ finished: trips.finished })
      .from(trips)
      .where(eq(trips.id, tripId))
      .for('update')

    if (trip?.finished === true) throw new TripFinishedError()

    const uniqueById = new Map<string, ExpenseRecord>()
    for (const expense of incoming) {
      uniqueById.set(expense.id, normalizeExpense(expense, tripId))
    }

    const incomingIds = [...uniqueById.keys()]
    if (incomingIds.length > 0) {
      const [conflict] = await transaction
        .select({ id: expenses.id })
        .from(expenses)
        .where(
          and(
            inArray(expenses.id, incomingIds),
            or(isNull(expenses.tripId), ne(expenses.tripId, tripId)),
          ),
        )
        .limit(1)

      if (conflict !== undefined) throw new ExpenseTripConflictError(conflict.id)
    }

    await transaction.delete(expenses).where(eq(expenses.tripId, tripId))

    if (uniqueById.size > 0) {
      const [last] = await transaction
        .select({ maxPosition: max(expenses.position) })
        .from(expenses)
      const start = (last?.maxPosition ?? -1) + 1
      await transaction.insert(expenses).values(
        [...uniqueById.values()].map((expense, index) => ({
          ...expense,
          position: start + index,
        })),
      )
    }

    return readOrderedExpenses(transaction)
  })
}
