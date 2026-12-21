import { asc, inArray } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { TripFinishedError } from './domainErrors.js'
import { trips } from './tripSchema.js'

type TripLockDatabase = Pick<PostgresJsDatabase, 'select'>

/**
 * Lockea los fletes existentes indicados en orden estable y lanza
 * `TripFinishedError` si alguno está terminado. Los ids inexistentes se ignoran.
 */
export async function lockTripsForUpdate(
  transaction: TripLockDatabase,
  tripIds: readonly (string | null)[],
): Promise<(typeof trips.$inferSelect)[]> {
  const ids = [
    ...new Set(tripIds.filter((tripId): tripId is string => tripId !== null)),
  ]

  if (ids.length === 0) return []

  const rows = await transaction
    .select()
    .from(trips)
    .where(inArray(trips.id, ids))
    .orderBy(asc(trips.id))
    .for('update')

  if (rows.some((row) => row.finished)) throw new TripFinishedError()

  return rows
}
