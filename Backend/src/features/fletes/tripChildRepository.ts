import { and, asc, eq } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { advances, fuelLoads, trips } from './tripSchema.js'
import { toAdvance, toFuelLoad, type AdvanceRecord, type FuelLoadRecord } from './tripMappers.js'

export type ChildRowsQueryDatabase = Pick<PostgresJsDatabase, 'select' | 'insert' | 'delete'>

export async function insertFuelLoads(
  database: ChildRowsQueryDatabase,
  tripId: string,
  loads: readonly FuelLoadRecord[],
): Promise<FuelLoadRecord[]> {
  if (loads.length === 0) return []

  const rows = await database
    .insert(fuelLoads)
    .values(loads.map((load, position) => ({ tripId, position, ...load })))
    .returning()

  return rows
    .sort((a, b) => a.position - b.position)
    .map(toFuelLoad)
}

export async function readTripFuelLoads(
  database: Pick<PostgresJsDatabase, 'select'>,
  ownerId: string,
  tripId: string,
): Promise<FuelLoadRecord[]> {
  const rows = await database
    .select({
      id: fuelLoads.id,
      odometer: fuelLoads.odometer,
      liters: fuelLoads.liters,
      amount: fuelLoads.amount,
      paymentMethod: fuelLoads.paymentMethod,
      fuelDate: fuelLoads.fuelDate,
      fuelGuide: fuelLoads.fuelGuide,
      creditPaid: fuelLoads.creditPaid,
      creditPaidAt: fuelLoads.creditPaidAt,
    })
    .from(fuelLoads)
    .innerJoin(trips, eq(fuelLoads.tripId, trips.id))
    .where(and(eq(fuelLoads.tripId, tripId), eq(trips.userId, ownerId)))
    .orderBy(asc(fuelLoads.position))

  return rows.map(toFuelLoad)
}

export async function readAllFuelLoads(
  database: Pick<PostgresJsDatabase, 'select'>,
  ownerId: string,
): Promise<Map<string, FuelLoadRecord[]>> {
  const rows = await database
    .select({
      tripId: fuelLoads.tripId,
      id: fuelLoads.id,
      odometer: fuelLoads.odometer,
      liters: fuelLoads.liters,
      amount: fuelLoads.amount,
      paymentMethod: fuelLoads.paymentMethod,
      fuelDate: fuelLoads.fuelDate,
      fuelGuide: fuelLoads.fuelGuide,
      creditPaid: fuelLoads.creditPaid,
      creditPaidAt: fuelLoads.creditPaidAt,
    })
    .from(fuelLoads)
    .innerJoin(trips, eq(fuelLoads.tripId, trips.id))
    .where(eq(trips.userId, ownerId))
    .orderBy(asc(fuelLoads.tripId), asc(fuelLoads.position))
  const loadsByTrip = new Map<string, FuelLoadRecord[]>()

  for (const row of rows) {
    const loads = loadsByTrip.get(row.tripId)
    if (loads === undefined) {
      loadsByTrip.set(row.tripId, [toFuelLoad(row)])
    } else {
      loads.push(toFuelLoad(row))
    }
  }

  return loadsByTrip
}

export async function insertAdvances(
  database: ChildRowsQueryDatabase,
  tripId: string,
  advanceRows: readonly AdvanceRecord[],
): Promise<AdvanceRecord[]> {
  if (advanceRows.length === 0) return []

  const rows = await database
    .insert(advances)
    .values(advanceRows.map((advance, position) => ({ tripId, position, ...advance })))
    .returning()

  return rows
    .sort((a, b) => a.position - b.position)
    .map(toAdvance)
}

export async function readTripAdvances(
  database: Pick<PostgresJsDatabase, 'select'>,
  ownerId: string,
  tripId: string,
): Promise<AdvanceRecord[]> {
  const rows = await database
    .select({
      id: advances.id,
      date: advances.date,
      category: advances.category,
      concept: advances.concept,
      amount: advances.amount,
    })
    .from(advances)
    .innerJoin(trips, eq(advances.tripId, trips.id))
    .where(and(eq(advances.tripId, tripId), eq(trips.userId, ownerId)))
    .orderBy(asc(advances.position))

  return rows.map(toAdvance)
}

export async function readAllAdvances(
  database: Pick<PostgresJsDatabase, 'select'>,
  ownerId: string,
): Promise<Map<string, AdvanceRecord[]>> {
  const rows = await database
    .select({
      tripId: advances.tripId,
      id: advances.id,
      date: advances.date,
      category: advances.category,
      concept: advances.concept,
      amount: advances.amount,
    })
    .from(advances)
    .innerJoin(trips, eq(advances.tripId, trips.id))
    .where(eq(trips.userId, ownerId))
    .orderBy(asc(advances.tripId), asc(advances.position))
  const advancesByTrip = new Map<string, AdvanceRecord[]>()

  for (const row of rows) {
    const tripAdvances = advancesByTrip.get(row.tripId)
    if (tripAdvances === undefined) {
      advancesByTrip.set(row.tripId, [toAdvance(row)])
    } else {
      tripAdvances.push(toAdvance(row))
    }
  }

  return advancesByTrip
}
