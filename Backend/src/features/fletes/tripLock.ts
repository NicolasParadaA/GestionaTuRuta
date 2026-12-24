import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { TripFinishedError } from './domainErrors.js'
import { trips } from './tripSchema.js'

type TripLockDatabase = Pick<PostgresJsDatabase, 'select'>

/**
 * Shared advisory lock for every expense write, including trash/restore/permanent
 * operations that move or delete expense rows with a trip.
 */
export async function lockExpenseWrites(
  transaction: Pick<PostgresJsDatabase, 'execute'>,
): Promise<void> {
  await transaction.execute(
    sql`select pg_advisory_xact_lock(hashtext('mi-cuaderno-de-ruta.expenses'))`,
  )
}

/**
 * Non-blocking variant of the shared expense advisory lock for background work
 * that can skip a pass instead of waiting.
 */
export async function tryLockExpenseWrites(
  transaction: Pick<PostgresJsDatabase, 'execute'>,
): Promise<boolean> {
  const rows = (await transaction.execute(
    sql`select pg_try_advisory_xact_lock(hashtext('mi-cuaderno-de-ruta.expenses')) as locked`,
  )) as unknown as Array<{ locked?: unknown }>
  return rows[0]?.locked === true
}

/**
 * Locks the existing active trips in stable order and throws `TripFinishedError`
 * when any is finished. Missing or trashed ids are ignored.
 */
export async function lockTripsForUpdate(
  transaction: TripLockDatabase,
  ownerId: string,
  tripIds: readonly (string | null)[],
): Promise<(typeof trips.$inferSelect)[]> {
  const ids = [
    ...new Set(tripIds.filter((tripId): tripId is string => tripId !== null)),
  ]

  if (ids.length === 0) return []

  const rows = await transaction
    .select()
    .from(trips)
    .where(and(inArray(trips.id, ids), eq(trips.userId, ownerId), isNull(trips.deletedAt)))
    .orderBy(asc(trips.id))
    .for('update')

  if (rows.some((row) => row.finished)) throw new TripFinishedError()

  return rows
}

/**
 * Locks a single owned trip by id regardless of whether it is active or trashed,
 * so trash/restore/permanent operations act on the current state without races.
 */
export async function lockTripByIdForUpdate(
  transaction: TripLockDatabase,
  ownerId: string,
  id: string,
): Promise<(typeof trips.$inferSelect) | undefined> {
  const [row] = await transaction
    .select()
    .from(trips)
    .where(and(eq(trips.id, id), eq(trips.userId, ownerId)))
    .for('update')

  return row
}
