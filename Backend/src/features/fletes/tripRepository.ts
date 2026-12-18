import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { trips } from './tripSchema.js'

/** Un flete tal como queda guardado en la tabla `trips`. */
export type TripRecord = typeof trips.$inferSelect

/** Guarda un flete y devuelve la fila tal como la dejó PostgreSQL. */
export async function saveTrip(
  database: PostgresJsDatabase,
  trip: TripRecord,
): Promise<TripRecord> {
  const [stored] = await database.insert(trips).values(trip).returning()

  if (stored === undefined) {
    throw new Error('PostgreSQL did not return the saved trip')
  }

  return stored
}

/** Lista todos los fletes guardados. */
export async function listTrips(database: PostgresJsDatabase): Promise<TripRecord[]> {
  return database.select().from(trips)
}
