import { asc, eq } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import type { TripUpdateInput } from './tripInput.js'
import { advances, fuelLoads, trips } from './tripSchema.js'

export class TripFinishedError extends Error {
  constructor() {
    super('Trip is finished')
    this.name = 'TripFinishedError'
  }
}

/** Una carga de combustible tal como la expone la API, sin `tripId` ni `position`. */
export type FuelLoadRecord = {
  id: string
  odometer: number | null
  liters: number | null
  amount: number | null
}

/** Un abono tal como lo expone la API, sin `tripId` ni `position`. */
export type AdvanceRecord = {
  id: string
  date: string
  concept: string
  amount: number | null
}

/** Un flete guardado con sus cargas de combustible y abonos en orden de `position`. */
export type TripRecord = typeof trips.$inferSelect & {
  fuelLoads: FuelLoadRecord[]
  advances: AdvanceRecord[]
}

/** Entrada para guardar un flete nuevo junto con sus cargas y abonos opcionales. */
export type SaveTripInput = typeof trips.$inferInsert & {
  fuelLoads?: FuelLoadRecord[] | undefined
  advances?: AdvanceRecord[] | undefined
}

type ChildRowsQueryDatabase = Pick<PostgresJsDatabase, 'select' | 'insert' | 'delete'>

type FuelLoadRow = typeof fuelLoads.$inferSelect
type AdvanceRow = typeof advances.$inferSelect

function toFuelLoad(row: FuelLoadRow): FuelLoadRecord {
  return {
    id: row.id,
    odometer: row.odometer,
    liters: row.liters,
    amount: row.amount,
  }
}

function toAdvance(row: AdvanceRow): AdvanceRecord {
  return {
    id: row.id,
    date: row.date,
    concept: row.concept,
    amount: row.amount,
  }
}

async function insertFuelLoads(
  database: ChildRowsQueryDatabase,
  tripId: string,
  loads: FuelLoadRecord[],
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

async function readTripFuelLoads(
  database: Pick<PostgresJsDatabase, 'select'>,
  tripId: string,
): Promise<FuelLoadRecord[]> {
  const rows = await database
    .select()
    .from(fuelLoads)
    .where(eq(fuelLoads.tripId, tripId))
    .orderBy(asc(fuelLoads.position))

  return rows.map(toFuelLoad)
}

async function readAllFuelLoads(
  database: Pick<PostgresJsDatabase, 'select'>,
): Promise<Map<string, FuelLoadRecord[]>> {
  const rows = await database
    .select()
    .from(fuelLoads)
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

async function insertAdvances(
  database: ChildRowsQueryDatabase,
  tripId: string,
  advanceRows: AdvanceRecord[],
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

async function readTripAdvances(
  database: Pick<PostgresJsDatabase, 'select'>,
  tripId: string,
): Promise<AdvanceRecord[]> {
  const rows = await database
    .select()
    .from(advances)
    .where(eq(advances.tripId, tripId))
    .orderBy(asc(advances.position))

  return rows.map(toAdvance)
}

async function readAllAdvances(
  database: Pick<PostgresJsDatabase, 'select'>,
): Promise<Map<string, AdvanceRecord[]>> {
  const rows = await database
    .select()
    .from(advances)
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

/** Guarda un flete, sus cargas y sus abonos en una transacción y lo devuelve. */
export async function saveTrip(
  database: PostgresJsDatabase,
  trip: SaveTripInput,
): Promise<TripRecord> {
  const {
    fuelLoads: loads = [],
    advances: advanceRows = [],
    finished: _finished,
    ...core
  } = trip

  return database.transaction(async (transaction) => {
    const [stored] = await transaction.insert(trips).values(core).returning()

    if (stored === undefined) {
      throw new Error('PostgreSQL did not return the saved trip')
    }

    return {
      ...stored,
      fuelLoads: await insertFuelLoads(transaction, stored.id, loads),
      advances: await insertAdvances(transaction, stored.id, advanceRows),
    }
  })
}

/** Lista todos los fletes guardados con sus cargas y abonos ordenados. */
export async function listTrips(database: PostgresJsDatabase): Promise<TripRecord[]> {
  const storedTrips = await database.select().from(trips)
  const loadsByTrip = await readAllFuelLoads(database)
  const advancesByTrip = await readAllAdvances(database)

  return storedTrips.map((stored) => ({
    ...stored,
    fuelLoads: loadsByTrip.get(stored.id) ?? [],
    advances: advancesByTrip.get(stored.id) ?? [],
  }))
}

/** Obtiene un flete por id con sus cargas y abonos ordenados o null si no existe. */
export async function getTripById(
  database: PostgresJsDatabase,
  id: string,
): Promise<TripRecord | null> {
  const [stored] = await database.select().from(trips).where(eq(trips.id, id))

  if (stored === undefined) return null

  return {
    ...stored,
    fuelLoads: await readTripFuelLoads(database, stored.id),
    advances: await readTripAdvances(database, stored.id),
  }
}

/**
 * Actualiza un flete existente y devuelve el guardado o null si no existe.
 *
 * Si la entrada trae `fuelLoads` o `advances`, reemplaza la lista completa en
 * la misma transacción; si se omite, conserva las filas ya guardadas.
 */
export async function updateTrip(
  database: PostgresJsDatabase,
  id: string,
  input: TripUpdateInput,
): Promise<TripRecord | null> {
  const { fuelLoads: loads, advances: advanceRows, ...rest } = input
  const { finished: _ignoredFinished, ...core } = rest as typeof rest & {
    finished?: boolean
  }

  return database.transaction(async (transaction) => {
    const [existing] = await transaction
      .select()
      .from(trips)
      .where(eq(trips.id, id))
      .for('update')

    if (existing === undefined) return null
    if (existing.finished) throw new TripFinishedError()

    let updated = existing
    if (Object.keys(core).length > 0) {
      const [stored] = await transaction
        .update(trips)
        .set(core)
        .where(eq(trips.id, id))
        .returning()

      if (stored === undefined) return null
      updated = stored
    }

    let storedLoads: FuelLoadRecord[]
    if (loads === undefined) {
      storedLoads = await readTripFuelLoads(transaction, id)
    } else {
      await transaction.delete(fuelLoads).where(eq(fuelLoads.tripId, id))
      storedLoads = await insertFuelLoads(transaction, id, loads)
    }

    let storedAdvances: AdvanceRecord[]
    if (advanceRows === undefined) {
      storedAdvances = await readTripAdvances(transaction, id)
    } else {
      await transaction.delete(advances).where(eq(advances.tripId, id))
      storedAdvances = await insertAdvances(transaction, id, advanceRows)
    }

    return {
      ...updated,
      fuelLoads: storedLoads,
      advances: storedAdvances,
    }
  })
}

/** Marca o desmarca un flete como terminado y devuelve el flete con sus listas. */
export async function setTripFinished(
  database: PostgresJsDatabase,
  id: string,
  finished: boolean,
): Promise<TripRecord | null> {
  return database.transaction(async (transaction) => {
    const [updated] = await transaction
      .update(trips)
      .set({ finished })
      .where(eq(trips.id, id))
      .returning()

    if (updated === undefined) return null

    return {
      ...updated,
      fuelLoads: await readTripFuelLoads(transaction, id),
      advances: await readTripAdvances(transaction, id),
    }
  })
}
