import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, max } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import {
  activeExpensesCondition,
  toExpenseRecord,
  type ExpenseRecord,
} from './expenseRepository.js'
import { expenses } from './expenseSchema.js'
import {
  readAllAdvances,
  readAllFuelLoads,
  readTripAdvances,
  readTripFuelLoads,
} from './tripChildRepository.js'
import { requireDeletedAt, toTripRecord, type TripRecord } from './tripMappers.js'
import {
  lockExpenseWrites,
  lockTripByIdForUpdate,
  tryLockExpenseWrites,
} from './tripLock.js'
import { trips } from './tripSchema.js'

/** A trashed trip with its deletion marker and preserved expenses. */
export type TrashedTripRecord = TripRecord & {
  deletedAt: string
  expenses: ExpenseRecord[]
}

export type PermanentDeleteTripResult = 'deleted' | 'not_found' | 'not_in_trash'

/** Lists the owner's trashed trips most recently deleted first with their preserved expenses. */
export async function listTrashTrips(
  database: PostgresJsDatabase,
  ownerId: string,
): Promise<TrashedTripRecord[]> {
  return database.transaction(
    async (transaction) => {
      const storedTrips = await transaction
        .select()
        .from(trips)
        .where(and(eq(trips.userId, ownerId), isNotNull(trips.deletedAt)))
        .orderBy(desc(trips.deletedAt), asc(trips.id))

      if (storedTrips.length === 0) return []

      const tripIds = storedTrips.map((trip) => trip.id)
      const loadsByTrip = await readAllFuelLoads(transaction, ownerId)
      const advancesByTrip = await readAllAdvances(transaction, ownerId)
      const expenseRows = await transaction
        .select()
        .from(expenses)
        .where(
          and(
            eq(expenses.userId, ownerId),
            inArray(expenses.tripId, tripIds),
            isNotNull(expenses.deletedAt),
          ),
        )
        .orderBy(asc(expenses.position), asc(expenses.id))
      const expensesByTrip = new Map<string, ExpenseRecord[]>()

      for (const row of expenseRows) {
        if (row.tripId === null) continue
        const list = expensesByTrip.get(row.tripId)
        if (list === undefined) expensesByTrip.set(row.tripId, [toExpenseRecord(row)])
        else list.push(toExpenseRecord(row))
      }

      return storedTrips.map((stored) => ({
        ...toTripRecord(
          stored,
          loadsByTrip.get(stored.id) ?? [],
          advancesByTrip.get(stored.id) ?? [],
        ),
        deletedAt: requireDeletedAt(stored),
        expenses: expensesByTrip.get(stored.id) ?? [],
      }))
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}

/**
 * Moves an active trip and its active expenses to the trash. The `deletedAt`
 * marker is stored on both so everything is kept until purge or restore.
 */
export async function trashTrip(
  database: PostgresJsDatabase,
  ownerId: string,
  id: string,
  deletedAt = new Date().toISOString(),
): Promise<boolean> {
  return database.transaction(async (transaction) => {
    await lockExpenseWrites(transaction)
    const existing = await lockTripByIdForUpdate(transaction, ownerId, id)

    if (existing === undefined || existing.deletedAt !== null) return false

    await transaction
      .update(trips)
      .set({ deletedAt })
      .where(and(eq(trips.id, id), eq(trips.userId, ownerId)))
    await transaction
      .update(expenses)
      .set({ deletedAt })
      .where(
        and(
          eq(expenses.tripId, id),
          eq(expenses.userId, ownerId),
          isNull(expenses.deletedAt),
        ),
      )

    return true
  })
}

/** Restores an owned trashed trip with its expenses and returns the active trip record. */
export async function restoreTrip(
  database: PostgresJsDatabase,
  ownerId: string,
  id: string,
): Promise<TripRecord | null> {
  return database.transaction(async (transaction) => {
    await lockExpenseWrites(transaction)
    const existing = await lockTripByIdForUpdate(transaction, ownerId, id)

    if (existing === undefined || existing.deletedAt === null) return null

    const restoredExpenses = await transaction
      .select()
      .from(expenses)
      .where(and(eq(expenses.tripId, id), eq(expenses.userId, ownerId)))
      .orderBy(asc(expenses.position), asc(expenses.id))
    const [lastActive] = await transaction
      .select({ maxPosition: max(expenses.position) })
      .from(expenses)
      .where(activeExpensesCondition(ownerId))
    const firstPosition = (lastActive?.maxPosition ?? -1) + 1

    const [updated] = await transaction
      .update(trips)
      .set({ deletedAt: null })
      .where(and(eq(trips.id, id), eq(trips.userId, ownerId)))
      .returning()

    if (updated === undefined) {
      throw new Error('PostgreSQL did not return the restored trip')
    }

    for (const [index, expense] of restoredExpenses.entries()) {
      await transaction
        .update(expenses)
        .set({ deletedAt: null, position: firstPosition + index })
        .where(
          and(
            eq(expenses.id, expense.id),
            eq(expenses.userId, ownerId),
            eq(expenses.tripId, id),
          ),
        )
    }

    return toTripRecord(
      updated,
      await readTripFuelLoads(transaction, ownerId, id),
      await readTripAdvances(transaction, ownerId, id),
    )
  })
}

/** Permanently deletes a trashed trip of the owner with its expenses, fuel loads and advances. */
export async function permanentlyDeleteTrip(
  database: PostgresJsDatabase,
  ownerId: string,
  id: string,
): Promise<PermanentDeleteTripResult> {
  return database.transaction(async (transaction) => {
    await lockExpenseWrites(transaction)
    const existing = await lockTripByIdForUpdate(transaction, ownerId, id)

    if (existing === undefined) return 'not_found'
    if (existing.deletedAt === null) return 'not_in_trash'

    await transaction
      .delete(expenses)
      .where(and(eq(expenses.tripId, id), eq(expenses.userId, ownerId)))
    await transaction
      .delete(trips)
      .where(and(eq(trips.id, id), eq(trips.userId, ownerId)))

    return 'deleted'
  })
}

const TRASH_RETENTION_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

/** Deletes trashed trips 30 days old or more and returns how many were removed. */
export async function purgeExpiredTrash(
  database: PostgresJsDatabase,
  now: Date = new Date(),
): Promise<number> {
  const cutoff = new Date(now.getTime() - TRASH_RETENTION_DAYS * DAY_MS).toISOString()

  return database.transaction(async (transaction) => {
    if (!(await tryLockExpenseWrites(transaction))) return 0
    const expired = await transaction
      .select({ id: trips.id })
      .from(trips)
      .where(and(isNotNull(trips.deletedAt), lte(trips.deletedAt, cutoff)))
      .for('update')
    const expiredIds = expired.map((row) => row.id)

    if (expiredIds.length === 0) return 0

    await transaction.delete(expenses).where(inArray(expenses.tripId, expiredIds))
    await transaction.delete(trips).where(inArray(trips.id, expiredIds))

    return expiredIds.length
  })
}
