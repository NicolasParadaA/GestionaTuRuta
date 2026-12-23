import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, max } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { TripAlreadyExistsError } from './domainErrors.js'
import { expenses } from './expenseSchema.js'
import {
  activeExpensesCondition,
  toExpenseRecord,
  type ExpenseRecord,
} from './expenseRepository.js'
import type { TripUpdateInput } from './tripInput.js'
import {
  lockExpenseWrites,
  lockTripByIdForUpdate,
  lockTripsForUpdate,
  tryLockExpenseWrites,
} from './tripLock.js'
import { advances, fuelLoads, trips } from './tripSchema.js'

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
export type TripRecord = Omit<typeof trips.$inferSelect, 'deletedAt'> & {
  fuelLoads: FuelLoadRecord[]
  advances: AdvanceRecord[]
}

/** A trashed trip with its deletion marker and preserved expenses. */
export type TrashedTripRecord = TripRecord & {
  deletedAt: string
  expenses: ExpenseRecord[]
}

/** Entrada para guardar un flete nuevo junto con sus cargas y abonos opcionales. */
export type SaveTripInput = Omit<typeof trips.$inferInsert, 'finished' | 'deletedAt'> & {
  fuelLoads?: FuelLoadRecord[] | undefined
  advances?: AdvanceRecord[] | undefined
}

export type PermanentDeleteTripResult = 'deleted' | 'not_found' | 'not_in_trash'

type ChildRowsQueryDatabase = Pick<PostgresJsDatabase, 'select' | 'insert' | 'delete'>

type TripRow = typeof trips.$inferSelect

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

function toTripRecord(
  stored: TripRow,
  tripFuelLoads: FuelLoadRecord[],
  tripAdvances: AdvanceRecord[],
): TripRecord {
  const { deletedAt: _deletedAt, ...core } = stored
  return {
    ...core,
    fuelLoads: tripFuelLoads,
    advances: tripAdvances,
  }
}

function requireDeletedAt(stored: TripRow): string {
  if (stored.deletedAt === null) {
    throw new Error(`Trashed trip ${stored.id} is missing deletedAt`)
  }
  return stored.deletedAt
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
  const { fuelLoads: loads = [], advances: advanceRows = [], ...core } = trip

  return database.transaction(async (transaction) => {
    const [stored] = await transaction.insert(trips).values(core).returning()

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
  trip: SaveTripInput,
): Promise<CreateTripResult> {
  const { fuelLoads: loads = [], advances: advanceRows = [], ...core } = trip

  return database.transaction(async (transaction) => {
    const [inserted] = await transaction
      .insert(trips)
      .values(core)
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
    if (existingRow.deletedAt !== null) {
      throw new TripAlreadyExistsError()
    }
    const existing = toTripRecord(
      existingRow,
      await readTripFuelLoads(transaction, existingRow.id),
      await readTripAdvances(transaction, existingRow.id),
    )
    if (!matchesExistingTrip(existing, core, loads, advanceRows)) {
      throw new TripAlreadyExistsError()
    }
    return { trip: existing, created: false }
  })
}

/** Lists all active trips with their ordered fuel loads and advances. */
export async function listTrips(database: PostgresJsDatabase): Promise<TripRecord[]> {
  const storedTrips = await database
    .select()
    .from(trips)
    .where(isNull(trips.deletedAt))
    .orderBy(desc(trips.updatedAt), asc(trips.id))
  const loadsByTrip = await readAllFuelLoads(database)
  const advancesByTrip = await readAllAdvances(database)

  return storedTrips.map((stored) =>
    toTripRecord(
      stored,
      loadsByTrip.get(stored.id) ?? [],
      advancesByTrip.get(stored.id) ?? [],
    ),
  )
}

/** Lists trashed trips most recently deleted first with their preserved expenses. */
export async function listTrashTrips(
  database: PostgresJsDatabase,
): Promise<TrashedTripRecord[]> {
  return database.transaction(
    async (transaction) => {
      const storedTrips = await transaction
        .select()
        .from(trips)
        .where(isNotNull(trips.deletedAt))
        .orderBy(desc(trips.deletedAt), asc(trips.id))

      if (storedTrips.length === 0) return []

      const tripIds = storedTrips.map((trip) => trip.id)
      const loadsByTrip = await readAllFuelLoads(transaction)
      const advancesByTrip = await readAllAdvances(transaction)
      const expenseRows = await transaction
        .select()
        .from(expenses)
        .where(and(inArray(expenses.tripId, tripIds), isNotNull(expenses.deletedAt)))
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

async function readTripRecord(
  database: Pick<PostgresJsDatabase, 'select'>,
  id: string,
): Promise<TripRecord | null> {
  const [stored] = await database
    .select()
    .from(trips)
    .where(and(eq(trips.id, id), isNull(trips.deletedAt)))

  if (stored === undefined) return null

  return toTripRecord(
    stored,
    await readTripFuelLoads(database, stored.id),
    await readTripAdvances(database, stored.id),
  )
}

/** Gets an active trip by id with its ordered fuel loads and advances, or null when absent. */
export async function getTripById(
  database: PostgresJsDatabase,
  id: string,
): Promise<TripRecord | null> {
  return readTripRecord(database, id)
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
  const { fuelLoads: loads, advances: advanceRows, ...core } = input

  return database.transaction(async (transaction) => {
    const [existing] = await lockTripsForUpdate(transaction, [id])

    if (existing === undefined) return null

    let updated = existing
    if (Object.keys(core).length > 0) {
      const [stored] = await transaction
        .update(trips)
        .set(core)
        .where(eq(trips.id, id))
        .returning()

      if (stored === undefined) {
        throw new Error('PostgreSQL did not return the updated trip')
      }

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

    return toTripRecord(updated, storedLoads, storedAdvances)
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
      .where(and(eq(trips.id, id), isNull(trips.deletedAt)))
      .returning()

    if (updated === undefined) return null

    return toTripRecord(
      updated,
      await readTripFuelLoads(transaction, id),
      await readTripAdvances(transaction, id),
    )
  })
}

/**
 * Moves an active trip and its active expenses to the trash. The `deletedAt`
 * marker is stored on both so everything is kept until purge or restore.
 */
export async function trashTrip(
  database: PostgresJsDatabase,
  id: string,
  deletedAt = new Date().toISOString(),
): Promise<boolean> {
  return database.transaction(async (transaction) => {
    await lockExpenseWrites(transaction)
    const existing = await lockTripByIdForUpdate(transaction, id)

    if (existing === undefined || existing.deletedAt !== null) return false

    await transaction.update(trips).set({ deletedAt }).where(eq(trips.id, id))
    await transaction
      .update(expenses)
      .set({ deletedAt })
      .where(and(eq(expenses.tripId, id), isNull(expenses.deletedAt)))

    return true
  })
}

/** Restores a trashed trip with its expenses and returns the active trip record. */
export async function restoreTrip(
  database: PostgresJsDatabase,
  id: string,
): Promise<TripRecord | null> {
  return database.transaction(async (transaction) => {
    await lockExpenseWrites(transaction)
    const existing = await lockTripByIdForUpdate(transaction, id)

    if (existing === undefined || existing.deletedAt === null) return null

    const restoredExpenses = await transaction
      .select()
      .from(expenses)
      .where(eq(expenses.tripId, id))
      .orderBy(asc(expenses.position), asc(expenses.id))
    const [lastActive] = await transaction
      .select({ maxPosition: max(expenses.position) })
      .from(expenses)
      .where(activeExpensesCondition())
    const firstPosition = (lastActive?.maxPosition ?? -1) + 1

    const [updated] = await transaction
      .update(trips)
      .set({ deletedAt: null })
      .where(eq(trips.id, id))
      .returning()

    if (updated === undefined) {
      throw new Error('PostgreSQL did not return the restored trip')
    }

    for (const [index, expense] of restoredExpenses.entries()) {
      await transaction
        .update(expenses)
        .set({ deletedAt: null, position: firstPosition + index })
        .where(eq(expenses.id, expense.id))
    }

    return toTripRecord(
      updated,
      await readTripFuelLoads(transaction, id),
      await readTripAdvances(transaction, id),
    )
  })
}

/** Permanently deletes a trashed trip with its expenses, fuel loads and advances. */
export async function permanentlyDeleteTrip(
  database: PostgresJsDatabase,
  id: string,
): Promise<PermanentDeleteTripResult> {
  return database.transaction(async (transaction) => {
    await lockExpenseWrites(transaction)
    const existing = await lockTripByIdForUpdate(transaction, id)

    if (existing === undefined) return 'not_found'
    if (existing.deletedAt === null) return 'not_in_trash'

    await transaction.delete(expenses).where(eq(expenses.tripId, id))
    await transaction.delete(trips).where(eq(trips.id, id))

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
