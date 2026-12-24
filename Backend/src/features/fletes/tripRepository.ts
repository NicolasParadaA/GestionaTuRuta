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
export type TripRecord = Omit<typeof trips.$inferSelect, 'deletedAt' | 'userId'> & {
  fuelLoads: FuelLoadRecord[]
  advances: AdvanceRecord[]
}

/** A trashed trip with its deletion marker and preserved expenses. */
export type TrashedTripRecord = TripRecord & {
  deletedAt: string
  expenses: ExpenseRecord[]
}

/** Entrada para guardar un flete nuevo junto con sus cargas y abonos opcionales. */
export type SaveTripInput = Omit<typeof trips.$inferInsert, 'finished' | 'deletedAt' | 'userId'> & {
  fuelLoads?: FuelLoadRecord[] | undefined
  advances?: AdvanceRecord[] | undefined
}

export type PermanentDeleteTripResult = 'deleted' | 'not_found' | 'not_in_trash'

type ChildRowsQueryDatabase = Pick<PostgresJsDatabase, 'select' | 'insert' | 'delete'>

type TripRow = typeof trips.$inferSelect

type FuelLoadRow = typeof fuelLoads.$inferSelect
type AdvanceRow = typeof advances.$inferSelect

function toFuelLoad(row: Pick<FuelLoadRow, 'id' | 'odometer' | 'liters' | 'amount'>): FuelLoadRecord {
  return {
    id: row.id,
    odometer: row.odometer,
    liters: row.liters,
    amount: row.amount,
  }
}

function toAdvance(row: Pick<AdvanceRow, 'id' | 'date' | 'concept' | 'amount'>): AdvanceRecord {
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
  const { deletedAt: _deletedAt, userId: _userId, ...core } = stored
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
  ownerId: string,
  tripId: string,
): Promise<FuelLoadRecord[]> {
  const rows = await database
    .select({
      id: fuelLoads.id,
      odometer: fuelLoads.odometer,
      liters: fuelLoads.liters,
      amount: fuelLoads.amount,
    })
    .from(fuelLoads)
    .innerJoin(trips, eq(fuelLoads.tripId, trips.id))
    .where(and(eq(fuelLoads.tripId, tripId), eq(trips.userId, ownerId)))
    .orderBy(asc(fuelLoads.position))

  return rows.map(toFuelLoad)
}

async function readAllFuelLoads(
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
  ownerId: string,
  tripId: string,
): Promise<AdvanceRecord[]> {
  const rows = await database
    .select({
      id: advances.id,
      date: advances.date,
      concept: advances.concept,
      amount: advances.amount,
    })
    .from(advances)
    .innerJoin(trips, eq(advances.tripId, trips.id))
    .where(and(eq(advances.tripId, tripId), eq(trips.userId, ownerId)))
    .orderBy(asc(advances.position))

  return rows.map(toAdvance)
}

async function readAllAdvances(
  database: Pick<PostgresJsDatabase, 'select'>,
  ownerId: string,
): Promise<Map<string, AdvanceRecord[]>> {
  const rows = await database
    .select({
      tripId: advances.tripId,
      id: advances.id,
      date: advances.date,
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
    const [updated] = await transaction
      .update(trips)
      .set({ finished })
      .where(and(eq(trips.id, id), eq(trips.userId, ownerId), isNull(trips.deletedAt)))
      .returning()

    if (updated === undefined) return null

    return toTripRecord(
      updated,
      await readTripFuelLoads(transaction, ownerId, id),
      await readTripAdvances(transaction, ownerId, id),
    )
  })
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
