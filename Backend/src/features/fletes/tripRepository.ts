import { and, asc, desc, eq, isNull } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import {
  TripAlreadyExistsError,
  TripDeliveryDateRequiredError,
  TripFreightValueRequiredError,
  TripFuelPaymentMethodRequiredError,
} from './domainErrors.js'
import {
  insertAdvances,
  insertFuelLoads,
  readAllAdvances,
  readAllFuelLoads,
  readTripAdvances,
  readTripFuelLoads,
} from './tripChildRepository.js'
import { toTripRecord, type AdvanceRecord, type FuelLoadRecord, type TripRecord } from './tripMappers.js'
import type { TripUpdateInput } from './tripInput.js'
import { lockTripsForUpdate } from './tripLock.js'
import { advances, fuelLoads, trips } from './tripSchema.js'

/** Entrada para guardar un flete nuevo junto con sus cargas y abonos opcionales. */
export type SaveTripInput = Omit<typeof trips.$inferInsert, 'finished' | 'deletedAt' | 'userId'> & {
  fuelLoads?: FuelLoadRecord[] | undefined
  advances?: AdvanceRecord[] | undefined
}

/** Guarda un flete, sus cargas y sus abonos en una transacción y lo devuelve. */
export async function saveTrip(
  database: PostgresJsDatabase,
  ownerId: string,
  trip: SaveTripInput,
): Promise<TripRecord> {
  const { fuelLoads: loads = [], advances: advanceRows = [], ...core } = trip

  return database.transaction(async (transaction) => {
    const [stored] = await transaction
      .insert(trips)
      .values({ ...core, userId: ownerId })
      .returning()

    if (stored === undefined) {
      throw new Error('PostgreSQL did not return the saved trip')
    }

    return toTripRecord(
      stored,
      await insertFuelLoads(transaction, stored.id, loads),
      await insertAdvances(transaction, stored.id, advanceRows),
    )
  })
}

export interface CreateTripResult {
  trip: TripRecord
  created: boolean
}

type TripCoreInput = Omit<SaveTripInput, 'fuelLoads' | 'advances'>

type IncomingTripRecord = TripCoreInput & {
  fuelLoads: readonly FuelLoadRecord[]
  advances: readonly AdvanceRecord[]
}

type TripFieldMatchers = {
  [K in Exclude<keyof TripRecord, 'finished'>]: (
    existing: TripRecord[K],
    incoming: IncomingTripRecord[K],
  ) => boolean
} & {
  finished: null
}

function scalarEqual<T>(left: T, right: T): boolean {
  return left === right
}

const FUEL_LOAD_FIELDS = {
  id: true,
  odometer: true,
  liters: true,
  amount: true,
  paymentMethod: true,
} as const satisfies Record<keyof FuelLoadRecord, true>

function sameFuelLoad(left: FuelLoadRecord, right: FuelLoadRecord): boolean {
  for (const key of Object.keys(FUEL_LOAD_FIELDS) as Array<keyof FuelLoadRecord>) {
    if (left[key] !== right[key]) return false
  }
  return true
}

function sameFuelLoads(
  left: readonly FuelLoadRecord[],
  right: readonly FuelLoadRecord[],
): boolean {
  if (left.length !== right.length) return false
  return left.every((load, index) => {
    const other = right[index]
    return other !== undefined && sameFuelLoad(load, other)
  })
}

const ADVANCE_FIELDS = {
  id: true,
  date: true,
  concept: true,
  amount: true,
} as const satisfies Record<keyof AdvanceRecord, true>

function sameAdvance(left: AdvanceRecord, right: AdvanceRecord): boolean {
  for (const key of Object.keys(ADVANCE_FIELDS) as Array<keyof AdvanceRecord>) {
    if (left[key] !== right[key]) return false
  }
  return true
}

function sameAdvances(
  left: readonly AdvanceRecord[],
  right: readonly AdvanceRecord[],
): boolean {
  if (left.length !== right.length) return false
  return left.every((advance, index) => {
    const other = right[index]
    return other !== undefined && sameAdvance(advance, other)
  })
}

const TRIP_FIELD_MATCHERS: TripFieldMatchers = {
  id: scalarEqual,
  updatedAt: scalarEqual,
  date: scalarEqual,
  deliveryDate: scalarEqual,
  freightValue: scalarEqual,
  guide: scalarEqual,
  origin: scalarEqual,
  destination: scalarEqual,
  product: scalarEqual,
  weight: scalarEqual,
  startOdometer: scalarEqual,
  endOdometer: scalarEqual,
  departure: scalarEqual,
  arrival: scalarEqual,
  notes: scalarEqual,
  fuelLoads: sameFuelLoads,
  advances: sameAdvances,
  // `finished` is server-controlled and not part of the create payload, so a
  // retry remains compatible with an already finished trip.
  finished: null,
}

function matchesExistingTrip(
  existing: TripRecord,
  core: TripCoreInput,
  loads: readonly FuelLoadRecord[],
  advanceRows: readonly AdvanceRecord[],
): boolean {
  const incoming: IncomingTripRecord = {
    ...core,
    fuelLoads: loads,
    advances: advanceRows,
  }

  for (const key of Object.keys(TRIP_FIELD_MATCHERS) as Array<keyof TripRecord>) {
    const matcher = TRIP_FIELD_MATCHERS[key]
    if (matcher === null) continue
    const compare = matcher as unknown as (
      existingValue: unknown,
      incomingValue: unknown,
    ) => boolean
    if (!compare(existing[key], incoming[key as keyof IncomingTripRecord])) {
      return false
    }
  }

  return true
}

/**
 * Creates a trip retry-safely: identical retries return the existing trip with
 * `created: false` and write nothing; differing content raises a domain conflict.
 * `onConflictDoNothing` handles concurrent id races without aborting the transaction.
 */
export async function createTrip(
  database: PostgresJsDatabase,
  ownerId: string,
  trip: SaveTripInput,
): Promise<CreateTripResult> {
  const { fuelLoads: loads = [], advances: advanceRows = [], ...core } = trip

  return database.transaction(async (transaction) => {
    const [inserted] = await transaction
      .insert(trips)
      .values({ ...core, userId: ownerId })
      .onConflictDoNothing({ target: trips.id })
      .returning()

    if (inserted !== undefined) {
      return {
        trip: toTripRecord(
          inserted,
          await insertFuelLoads(transaction, inserted.id, loads),
          await insertAdvances(transaction, inserted.id, advanceRows),
        ),
        created: true,
      }
    }

    const [existingRow] = await transaction
      .select()
      .from(trips)
      .where(eq(trips.id, core.id))
    if (existingRow === undefined) {
      throw new Error('Trip could not be loaded after id conflict')
    }
    if (existingRow.userId !== ownerId) {
      throw new TripAlreadyExistsError()
    }
    if (existingRow.deletedAt !== null) {
      throw new TripAlreadyExistsError()
    }
    const existing = toTripRecord(
      existingRow,
      await readTripFuelLoads(transaction, ownerId, existingRow.id),
      await readTripAdvances(transaction, ownerId, existingRow.id),
    )
    if (!matchesExistingTrip(existing, core, loads, advanceRows)) {
      throw new TripAlreadyExistsError()
    }
    return { trip: existing, created: false }
  })
}

/** Lists all active trips of the owner with their ordered fuel loads and advances. */
export async function listTrips(
  database: PostgresJsDatabase,
  ownerId: string,
): Promise<TripRecord[]> {
  const storedTrips = await database
    .select()
    .from(trips)
    .where(and(eq(trips.userId, ownerId), isNull(trips.deletedAt)))
    .orderBy(desc(trips.updatedAt), asc(trips.id))
  if (storedTrips.length === 0) return []
  const loadsByTrip = await readAllFuelLoads(database, ownerId)
  const advancesByTrip = await readAllAdvances(database, ownerId)

  return storedTrips.map((stored) =>
    toTripRecord(
      stored,
      loadsByTrip.get(stored.id) ?? [],
      advancesByTrip.get(stored.id) ?? [],
    ),
  )
}

async function readTripRecord(
  database: Pick<PostgresJsDatabase, 'select'>,
  ownerId: string,
  id: string,
): Promise<TripRecord | null> {
  const [stored] = await database
    .select()
    .from(trips)
    .where(and(eq(trips.id, id), eq(trips.userId, ownerId), isNull(trips.deletedAt)))

  if (stored === undefined) return null

  return toTripRecord(
    stored,
    await readTripFuelLoads(database, ownerId, stored.id),
    await readTripAdvances(database, ownerId, stored.id),
  )
}

/** Gets an active trip of the owner by id with its ordered fuel loads and advances, or null when absent. */
export async function getTripById(
  database: PostgresJsDatabase,
  ownerId: string,
  id: string,
): Promise<TripRecord | null> {
  return readTripRecord(database, ownerId, id)
}

/**
 * Actualiza un flete existente y devuelve el guardado o null si no existe.
 *
 * Si la entrada trae `fuelLoads` o `advances`, reemplaza la lista completa en
 * la misma transacción; si se omite, conserva las filas ya guardadas.
 */
export async function updateTrip(
  database: PostgresJsDatabase,
  ownerId: string,
  id: string,
  input: TripUpdateInput,
): Promise<TripRecord | null> {
  const { fuelLoads: loads, advances: advanceRows, ...core } = input

  return database.transaction(async (transaction) => {
    const [existing] = await lockTripsForUpdate(transaction, ownerId, [id])

    if (existing === undefined) return null

    let updated = existing
    if (Object.keys(core).length > 0) {
      const [stored] = await transaction
        .update(trips)
        .set(core)
        .where(and(eq(trips.id, id), eq(trips.userId, ownerId)))
        .returning()

      if (stored === undefined) {
        throw new Error('PostgreSQL did not return the updated trip')
      }

      updated = stored
    }

    let storedLoads: FuelLoadRecord[]
    if (loads === undefined) {
      storedLoads = await readTripFuelLoads(transaction, ownerId, id)
    } else {
      await transaction.delete(fuelLoads).where(eq(fuelLoads.tripId, id))
      storedLoads = await insertFuelLoads(transaction, id, loads)
    }

    let storedAdvances: AdvanceRecord[]
    if (advanceRows === undefined) {
      storedAdvances = await readTripAdvances(transaction, ownerId, id)
    } else {
      await transaction.delete(advances).where(eq(advances.tripId, id))
      storedAdvances = await insertAdvances(transaction, id, advanceRows)
    }

    return toTripRecord(updated, storedLoads, storedAdvances)
  })
}

/** Marca o desmarca un flete del dueño como terminado y devuelve el flete con sus listas. */
export async function setTripFinished(
  database: PostgresJsDatabase,
  ownerId: string,
  id: string,
  finished: boolean,
): Promise<TripRecord | null> {
  return database.transaction(async (transaction) => {
    const [previous] = await transaction
      .select({ finished: trips.finished })
      .from(trips)
      .where(and(eq(trips.id, id), eq(trips.userId, ownerId), isNull(trips.deletedAt)))
    if (previous === undefined) return null

    const [updated] = await transaction
      .update(trips)
      .set({ finished })
      .where(and(eq(trips.id, id), eq(trips.userId, ownerId), isNull(trips.deletedAt)))
      .returning()

    if (updated === undefined) return null

    const finishing = finished && !previous.finished
    if (finishing && (updated.deliveryDate === null || updated.deliveryDate === '')) {
      throw new TripDeliveryDateRequiredError()
    }
    if (
      finishing &&
      (updated.freightValue === null ||
        !Number.isFinite(updated.freightValue) ||
        updated.freightValue <= 0)
    ) {
      throw new TripFreightValueRequiredError()
    }

    const storedLoads = await readTripFuelLoads(transaction, ownerId, id)
    if (finishing && storedLoads.some((load) => load.paymentMethod === null)) {
      throw new TripFuelPaymentMethodRequiredError()
    }

    return toTripRecord(
      updated,
      storedLoads,
      await readTripAdvances(transaction, ownerId, id),
    )
  })
}
