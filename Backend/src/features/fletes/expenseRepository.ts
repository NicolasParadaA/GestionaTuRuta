import { and, asc, eq, inArray, isNotNull, isNull, max, ne, or, sql } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { ExpenseTripConflictError, TripNotFoundError } from './domainErrors.js'
import {
  DEFAULT_EXPENSE_CATEGORY,
  isExpenseCategory,
  type ExpenseCategoryValue,
} from './expenseCategories.js'
import type { ExpenseInput, TripExpenseInput } from './expenseInput.js'
import { expenses } from './expenseSchema.js'
import { lockExpenseWrites, lockTripsForUpdate } from './tripLock.js'
import { trips } from './tripSchema.js'

/** Un gasto tal como lo expone la API, sin `position`. */
export type ExpenseRecord = {
  id: string
  tripId: string
  date: string
  concept: string
  amount: number | null
  category: ExpenseCategoryValue
  needsReview: boolean
}

type ExpenseRow = typeof expenses.$inferSelect

type ExpenseTransaction = Parameters<
  Parameters<PostgresJsDatabase['transaction']>[0]
>[0]

export function toExpenseRecord(row: ExpenseRow): ExpenseRecord {
  return {
    id: row.id,
    tripId: row.tripId ?? '',
    date: row.date,
    concept: row.concept,
    amount: row.amount,
    category:
      row.category === 'fuel' || isExpenseCategory(row.category)
        ? row.category
        : DEFAULT_EXPENSE_CATEGORY,
    needsReview: row.needsReview,
  }
}

function normalizeExpense(
  expense: ExpenseInput | TripExpenseInput,
  tripId: string,
  existingConcept = '',
): ExpenseRecord {
  return {
    id: expense.id,
    tripId,
    date: expense.date,
    concept: (expense.concept ?? existingConcept).trim(),
    amount: expense.amount,
    category: expense.category,
    needsReview: expense.needsReview,
  }
}

/**
 * Active expenses of one owner: owned, not trashed, associated to a trip and not
 * belonging to one of that owner's trashed trips. Legacy general expenses are excluded.
 */
export function activeExpensesCondition(ownerId: string) {
  return sql`${expenses.userId} = ${ownerId} and ${expenses.tripId} is not null and ${expenses.deletedAt} is null and not exists (
    select 1 from ${trips}
    where ${trips.id} = ${expenses.tripId}
      and ${trips.userId} = ${ownerId}
      and ${trips.deletedAt} is not null
  )`
}

async function readOrderedExpenses(
  database: Pick<PostgresJsDatabase, 'select'>,
  ownerId: string,
): Promise<ExpenseRecord[]> {
  const rows = await database
    .select()
    .from(expenses)
    .where(activeExpensesCondition(ownerId))
    .orderBy(asc(expenses.position), asc(expenses.id))

  return rows.map(toExpenseRecord)
}

async function rewriteExpenses(
  transaction: ExpenseTransaction,
  ownerId: string,
  records: ExpenseRecord[],
): Promise<ExpenseRecord[]> {
  await transaction.delete(expenses).where(activeExpensesCondition(ownerId))

  if (records.length === 0) return []

  const rows = await transaction
    .insert(expenses)
    .values(
      records.map((expense, position) => ({
        ...expense,
        userId: ownerId,
        position,
      })),
    )
    .returning()

  return rows
    .sort((a, b) => a.position - b.position)
    .map(toExpenseRecord)
}

/** Lista todos los gastos del dueño en el orden guardado por `position`. */
export async function listExpenses(
  database: PostgresJsDatabase,
  ownerId: string,
): Promise<ExpenseRecord[]> {
  return readOrderedExpenses(database, ownerId)
}

/**
 * Guarda la lista completa del dueño: parte de lo existente, quita `removed`,
 * reemplaza por id conservando la posición y agrega al final los ids nuevos.
 */
export async function replaceAllExpenses(
  database: PostgresJsDatabase,
  ownerId: string,
  incoming: readonly ExpenseInput[],
  removed: readonly string[] = [],
): Promise<ExpenseRecord[]> {
  return database.transaction(async (transaction) => {
    await lockExpenseWrites(transaction)
    const existing = await readOrderedExpenses(transaction, ownerId)
    const existingById = new Map(existing.map((expense) => [expense.id, expense]))

    const incomingIds = incoming.map((expense) => expense.id)
    if (incomingIds.length > 0) {
      const [hiddenConflict] = await transaction
        .select({ id: expenses.id })
        .from(expenses)
        .where(
          and(
            inArray(expenses.id, incomingIds),
            sql`not (${activeExpensesCondition(ownerId)})`,
          ),
        )
        .limit(1)

      if (hiddenConflict !== undefined) {
        throw new ExpenseTripConflictError(hiddenConflict.id)
      }
    }

    const touchedTripIds: string[] = []

    for (const removedId of removed) {
      const existingExpense = existingById.get(removedId)
      if (existingExpense !== undefined) touchedTripIds.push(existingExpense.tripId)
    }

    for (const expense of incoming) {
      const existingExpense = existingById.get(expense.id)
      if (existingExpense !== undefined) touchedTripIds.push(existingExpense.tripId)
      touchedTripIds.push(expense.tripId)
    }

    await lockTripsForUpdate(transaction, ownerId, touchedTripIds)

    const removedIds = new Set(removed)
    const byId = new Map<string, ExpenseRecord>()

    for (const existingExpense of existing) {
      if (!removedIds.has(existingExpense.id)) byId.set(existingExpense.id, existingExpense)
    }

    for (const expense of incoming) {
      const existingExpense = existingById.get(expense.id)
      byId.set(
        expense.id,
        normalizeExpense(expense, expense.tripId, existingExpense?.concept ?? ''),
      )
    }

    const records = [...byId.values()]
    const resultTripIds = [...new Set(records.map((expense) => expense.tripId))]
    if (resultTripIds.length > 0) {
      const activeTrips = await transaction
        .select({ id: trips.id })
        .from(trips)
        .where(
          and(
            inArray(trips.id, resultTripIds),
            eq(trips.userId, ownerId),
            isNull(trips.deletedAt),
          ),
        )
      const activeTripIds = new Set(activeTrips.map((trip) => trip.id))
      if (resultTripIds.some((tripId) => !activeTripIds.has(tripId))) {
        throw new TripNotFoundError()
      }
    }

    return rewriteExpenses(transaction, ownerId, records)
  })
}

/**
 * Reemplaza los gastos del flete `tripId` del dueño: quita solo los suyos de ese
 * flete, conserva el orden de los demás y aplica los entrantes con `tripId` forzado
 * a la ruta.
 */
export async function replaceForTripExpenses(
  database: PostgresJsDatabase,
  ownerId: string,
  tripId: string,
  incoming: readonly TripExpenseInput[],
): Promise<ExpenseRecord[]> {
  return database.transaction(async (transaction) => {
    await lockExpenseWrites(transaction)
    const lockedTrips = await lockTripsForUpdate(transaction, ownerId, [tripId])
    if (lockedTrips.length === 0) throw new TripNotFoundError()

    const existingTripRows = await transaction
      .select()
      .from(expenses)
      .where(
        and(
          eq(expenses.userId, ownerId),
          eq(expenses.tripId, tripId),
          isNull(expenses.deletedAt),
        ),
      )
    const existingConceptById = new Map(
      existingTripRows.map((row) => [row.id, row.concept]),
    )

    const uniqueById = new Map<string, ExpenseRecord>()
    for (const expense of incoming) {
      uniqueById.set(
        expense.id,
        normalizeExpense(expense, tripId, existingConceptById.get(expense.id) ?? ''),
      )
    }

    const incomingIds = [...uniqueById.keys()]
    if (incomingIds.length > 0) {
      const [conflict] = await transaction
        .select({ id: expenses.id })
        .from(expenses)
        .where(
          and(
            inArray(expenses.id, incomingIds),
            or(
              ne(expenses.userId, ownerId),
              isNotNull(expenses.deletedAt),
              isNull(expenses.tripId),
              ne(expenses.tripId, tripId),
            ),
          ),
        )
        .limit(1)

      if (conflict !== undefined) throw new ExpenseTripConflictError(conflict.id)
    }

    await transaction
      .delete(expenses)
      .where(
        and(
          eq(expenses.userId, ownerId),
          eq(expenses.tripId, tripId),
          isNull(expenses.deletedAt),
        ),
      )

    if (uniqueById.size > 0) {
      const [last] = await transaction
        .select({ maxPosition: max(expenses.position) })
        .from(expenses)
        .where(eq(expenses.userId, ownerId))
      const start = (last?.maxPosition ?? -1) + 1
      await transaction.insert(expenses).values(
        [...uniqueById.values()].map((expense, index) => ({
          ...expense,
          userId: ownerId,
          position: start + index,
        })),
      )
    }

    return readOrderedExpenses(transaction, ownerId)
  })
}
