import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { createApp } from '../../src/app.js'
import { parseDatabaseEnv } from '../../src/shared/env.js'
import { createDatabaseClient } from '../../src/shared/postgresConfig.js'
import type { ExpenseRecord } from '../../src/features/fletes/expenseRepository.js'
import {
  listExpenses,
  replaceAllExpenses,
} from '../../src/features/fletes/expenseRepository.js'
import { expenses } from '../../src/features/fletes/expenseSchema.js'
import { advances, fuelLoads, trips } from '../../src/features/fletes/tripSchema.js'
import type { TripRecord } from '../../src/features/fletes/tripMappers.js'
import { lockExpenseWrites } from '../../src/features/fletes/tripLock.js'
import { saveTrip } from '../../src/features/fletes/tripRepository.js'
import {
  listTrashTrips,
  purgeExpiredTrash,
  restoreTrip,
  trashTrip,
} from '../../src/features/fletes/tripTrashRepository.js'
import { installTestAuthEnv, installTestSession, TEST_AUTH_USER_ID } from '../support/auth.js'
import { createTestDatabase } from '../support/testDatabase.js'
import { startTestServer } from '../support/testServer.js'

installTestAuthEnv()

const OWNER = TEST_AUTH_USER_ID

const FIXTURE: TripRecord = {
  id: 'flete-papelera-1',
  updatedAt: '2026-03-14T10:00:00.000Z',
  date: '2026-03-14',
  deliveryDate: '2026-03-15',
  freightValue: null,
  guide: 'GR-4821',
  origin: 'Rosario',
  destination: 'Cordoba',
  product: 'Soja',
  weight: 1250.5,
  startOdometer: 104200.25,
  endOdometer: 104518.75,
  finished: false,
  fuelLoads: [
    {
      id: 'carga-1',
      odometer: 104300,
      liters: 35,
      amount: 48000,
      paymentMethod: 'shell',
      fuelDate: '2026-03-14',
      fuelGuide: 'G-TRASH-1',
      creditPaid: false,
      creditPaidAt: null,
    },
  ],
  advances: [{ id: 'abono-1', date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: 45000 }],
  departure: '08:15',
  arrival: '13:40',
  notes: 'Descarga en playa 3',
}

const ACTIVE_TRIP: TripRecord = { ...FIXTURE, id: 'flete-activo-2' }

const TRIP_EXPENSE: ExpenseRecord = {
  id: 'gasto-papelera-1',
  tripId: FIXTURE.id,
  date: '2026-03-14',
  concept: 'Peaje',
  amount: 1500.5,
  category: 'toll',
  needsReview: false,
}

const GENERAL_EXPENSE: ExpenseRecord = {
  id: 'gasto-general-1',
  tripId: 'flete-activo-2',
  date: '2026-03-14',
  concept: 'Almuerzo',
  amount: 1200,
  category: 'other',
  needsReview: false,
}

async function setupApi(t: TestContext) {
  const testDatabase = await createTestDatabase('test_trash_api')
  const server = await startTestServer(createApp(testDatabase.database))
  await installTestSession(t, server.baseUrl)

  t.after(async () => {
    await server.close()
    await testDatabase.drop()
  })

  return { baseUrl: server.baseUrl, database: testDatabase.database }
}

async function postTrip(baseUrl: string, trip: TripRecord): Promise<Response> {
  return fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trip),
  })
}

async function putExpenses(baseUrl: string, body: unknown): Promise<Response> {
  return fetch(`${baseUrl}/expenses`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

test('DELETE /trips/:id oculta el flete y sus gastos de las APIs activas y los conserva en la papelera', async (t) => {
  const { baseUrl } = await setupApi(t)

  assert.equal((await postTrip(baseUrl, ACTIVE_TRIP)).status, 201)
  const created = await postTrip(baseUrl, FIXTURE)
  assert.equal(created.status, 201)
  const createdBody = (await created.json()) as Record<string, unknown>
  assert.equal('deletedAt' in createdBody, false)

  const seededExpenses = await putExpenses(baseUrl, {
    expenses: [GENERAL_EXPENSE, TRIP_EXPENSE],
  })
  assert.equal(seededExpenses.status, 200)

  const missingDelete = await fetch(`${baseUrl}/trips/flete-inexistente`, { method: 'DELETE' })
  assert.equal(missingDelete.status, 404)
  assert.deepStrictEqual(await missingDelete.json(), {
    error: { message: 'Trip not found' },
  })

  const deleted = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, { method: 'DELETE' })
  assert.equal(deleted.status, 204)
  assert.equal(await deleted.text(), '')

  const deletedAgain = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, { method: 'DELETE' })
  assert.equal(deletedAgain.status, 404)
  assert.deepStrictEqual(await deletedAgain.json(), {
    error: { message: 'Trip not found' },
  })

  const listedTrips = await fetch(`${baseUrl}/trips`)
  assert.equal(listedTrips.status, 200)
  assert.deepStrictEqual(await listedTrips.json(), [ACTIVE_TRIP])

  const fetchedTrip = await fetch(`${baseUrl}/trips/${FIXTURE.id}`)
  assert.equal(fetchedTrip.status, 404)
  assert.deepStrictEqual(await fetchedTrip.json(), { error: { message: 'Trip not found' } })

  const updateTripResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...FIXTURE, notes: 'No debe guardarse' }),
  })
  assert.equal(updateTripResponse.status, 404)

  const finishedTripResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}/finished`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ finished: true }),
  })
  assert.equal(finishedTripResponse.status, 404)

  const tripExpensesResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}/expenses`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expenses: [] }),
  })
  assert.equal(tripExpensesResponse.status, 404)

  const listedExpenses = await fetch(`${baseUrl}/expenses`)
  assert.equal(listedExpenses.status, 200)
  assert.deepStrictEqual(await listedExpenses.json(), [GENERAL_EXPENSE])

  const trashResponse = await fetch(`${baseUrl}/trips/trash`)
  assert.equal(trashResponse.status, 200)
  const trash = (await trashResponse.json()) as Array<Record<string, unknown>>
  assert.equal(trash.length, 1)
  const trashed = trash[0]
  assert.ok(trashed !== undefined)
  assert.equal(typeof trashed['deletedAt'], 'string')
  assert.equal(Number.isNaN(Date.parse(trashed['deletedAt'] as string)), false)
  assert.deepStrictEqual(trashed, {
    ...FIXTURE,
    deletedAt: trashed['deletedAt'],
    expenses: [TRIP_EXPENSE],
  })
})

test('POST /trips con el id de un flete en papelera responde 409 sin restaurarlo ni sobrescribirlo', async (t) => {
  const { baseUrl } = await setupApi(t)

  assert.equal((await postTrip(baseUrl, FIXTURE)).status, 201)
  assert.equal((await fetch(`${baseUrl}/trips/${FIXTURE.id}`, { method: 'DELETE' })).status, 204)

  const response = await postTrip(baseUrl, FIXTURE)
  assert.equal(response.status, 409)
  assert.deepStrictEqual(await response.json(), {
    error: { message: 'Trip already exists' },
  })

  const trashResponse = await fetch(`${baseUrl}/trips/trash`)
  const trash = (await trashResponse.json()) as Array<Record<string, unknown>>
  assert.equal(trash.length, 1)
  assert.equal(trash[0]?.['id'], FIXTURE.id)
})

test('GET /trips/trash ordena los fletes por borrado más reciente primero', async (t) => {
  const { baseUrl, database } = await setupApi(t)

  for (const id of ['flete-viejo', 'flete-nuevo']) {
    const core = { ...FIXTURE_CORE, id, updatedAt: '2026-03-14T10:00:00.000Z' }
    const saved = await saveTrip(database, OWNER, core)
    assert.equal(saved.id, id)
  }

  assert.equal(
    await trashTrip(database, OWNER, 'flete-viejo', '2026-03-14T10:00:00.000Z'),
    true,
  )
  assert.equal(
    await trashTrip(database, OWNER, 'flete-nuevo', '2026-03-15T10:00:00.000Z'),
    true,
  )

  const response = await fetch(`${baseUrl}/trips/trash`)
  assert.equal(response.status, 200)
  const trash = (await response.json()) as Array<{ id: string }>
  assert.deepStrictEqual(
    trash.map((trip) => trip.id),
    ['flete-nuevo', 'flete-viejo'],
  )
})

test('POST /trips/:id/restore devuelve el flete activo con sus gastos, cargas y abonos', async (t) => {
  const { baseUrl } = await setupApi(t)

  assert.equal((await postTrip(baseUrl, ACTIVE_TRIP)).status, 201)
  assert.equal((await postTrip(baseUrl, FIXTURE)).status, 201)
  assert.equal(
    (await putExpenses(baseUrl, { expenses: [GENERAL_EXPENSE, TRIP_EXPENSE] })).status,
    200,
  )
  assert.equal((await fetch(`${baseUrl}/trips/${FIXTURE.id}`, { method: 'DELETE' })).status, 204)

  const restoreResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}/restore`, {
    method: 'POST',
  })
  assert.equal(restoreResponse.status, 200)
  const restored = (await restoreResponse.json()) as Record<string, unknown>
  assert.deepStrictEqual(restored, FIXTURE)
  assert.equal('deletedAt' in restored, false)

  const listedTrips = await fetch(`${baseUrl}/trips`)
  assert.deepStrictEqual(await listedTrips.json(), [ACTIVE_TRIP, FIXTURE])

  const listedExpenses = await fetch(`${baseUrl}/expenses`)
  assert.deepStrictEqual(await listedExpenses.json(), [GENERAL_EXPENSE, TRIP_EXPENSE])

  const trashResponse = await fetch(`${baseUrl}/trips/trash`)
  assert.deepStrictEqual(await trashResponse.json(), [])

  const restoreAgain = await fetch(`${baseUrl}/trips/${FIXTURE.id}/restore`, {
    method: 'POST',
  })
  assert.equal(restoreAgain.status, 404)
  assert.deepStrictEqual(await restoreAgain.json(), {
    error: { message: 'Trip not found' },
  })

  const restoreMissing = await fetch(`${baseUrl}/trips/flete-inexistente/restore`, {
    method: 'POST',
  })
  assert.equal(restoreMissing.status, 404)
  assert.deepStrictEqual(await restoreMissing.json(), {
    error: { message: 'Trip not found' },
  })
})

test('DELETE /trips/:id/permanent solo borra fletes en papelera con sus gastos, cargas y abonos', async (t) => {
  const { baseUrl, database } = await setupApi(t)

  assert.equal((await postTrip(baseUrl, ACTIVE_TRIP)).status, 201)
  assert.equal((await postTrip(baseUrl, FIXTURE)).status, 201)
  assert.equal(
    (await putExpenses(baseUrl, { expenses: [GENERAL_EXPENSE, TRIP_EXPENSE] })).status,
    200,
  )

  const activePermanent = await fetch(`${baseUrl}/trips/${FIXTURE.id}/permanent`, {
    method: 'DELETE',
  })
  assert.equal(activePermanent.status, 409)
  assert.deepStrictEqual(await activePermanent.json(), {
    error: { message: 'Trip is not in trash' },
  })

  const activeStillThere = await fetch(`${baseUrl}/trips/${FIXTURE.id}`)
  assert.equal(activeStillThere.status, 200)

  const missingPermanent = await fetch(`${baseUrl}/trips/flete-inexistente/permanent`, {
    method: 'DELETE',
  })
  assert.equal(missingPermanent.status, 404)
  assert.deepStrictEqual(await missingPermanent.json(), {
    error: { message: 'Trip not found' },
  })

  assert.equal((await fetch(`${baseUrl}/trips/${FIXTURE.id}`, { method: 'DELETE' })).status, 204)

  const purged = await fetch(`${baseUrl}/trips/${FIXTURE.id}/permanent`, {
    method: 'DELETE',
  })
  assert.equal(purged.status, 204)
  assert.equal(await purged.text(), '')

  const trashResponse = await fetch(`${baseUrl}/trips/trash`)
  assert.deepStrictEqual(await trashResponse.json(), [])
  const listedExpenses = await fetch(`${baseUrl}/expenses`)
  assert.deepStrictEqual(await listedExpenses.json(), [GENERAL_EXPENSE])

  const remainingTrips = await database.select().from(trips)
  const remainingLoads = await database.select().from(fuelLoads)
  const remainingAdvances = await database.select().from(advances)
  const remainingExpenses = await database.select().from(expenses)
  assert.deepStrictEqual(
    remainingTrips.map((trip) => trip.id),
    [ACTIVE_TRIP.id],
  )
  assert.deepStrictEqual(
    remainingLoads.map((load) => [load.tripId, load.id]),
    [[ACTIVE_TRIP.id, 'carga-1']],
  )
  assert.deepStrictEqual(
    remainingAdvances.map((advance) => [advance.tripId, advance.id]),
    [[ACTIVE_TRIP.id, 'abono-1']],
  )
  assert.deepStrictEqual(
    remainingExpenses.map((expense) => expense.id),
    [GENERAL_EXPENSE.id],
  )

  const missingAfterPurge = await fetch(`${baseUrl}/trips/${FIXTURE.id}/permanent`, {
    method: 'DELETE',
  })
  assert.equal(missingAfterPurge.status, 404)
})

test('PUT /expenses preserva los gastos de fletes en papelera y solo reescribe los activos', async (t) => {
  const { baseUrl } = await setupApi(t)

  const otherTrip: TripRecord = { ...FIXTURE, id: 'flete-activo-2' }
  assert.equal((await postTrip(baseUrl, FIXTURE)).status, 201)
  assert.equal((await postTrip(baseUrl, otherTrip)).status, 201)

  const otherExpense: ExpenseRecord = {
    ...TRIP_EXPENSE,
    id: 'gasto-activo-2',
    tripId: otherTrip.id,
    concept: 'Estacionamiento',
  }
  assert.equal(
    (
      await putExpenses(baseUrl, {
        expenses: [GENERAL_EXPENSE, TRIP_EXPENSE, otherExpense],
      })
    ).status,
    200,
  )

  assert.equal((await fetch(`${baseUrl}/trips/${FIXTURE.id}`, { method: 'DELETE' })).status, 204)

  const updatedGeneral: ExpenseRecord = { ...GENERAL_EXPENSE, concept: 'Almuerzo editado' }
  const newGeneral: ExpenseRecord = {
    ...GENERAL_EXPENSE,
    id: 'gasto-general-2',
    concept: 'Lavado',
  }
  const replaceResponse = await putExpenses(baseUrl, {
    expenses: [updatedGeneral, newGeneral],
    removed: [TRIP_EXPENSE.id],
  })
  assert.equal(replaceResponse.status, 200)
  assert.deepStrictEqual(await replaceResponse.json(), [
    updatedGeneral,
    otherExpense,
    newGeneral,
  ])

  const listed = await fetch(`${baseUrl}/expenses`)
  assert.deepStrictEqual(await listed.json(), [updatedGeneral, otherExpense, newGeneral])

  const trashResponse = await fetch(`${baseUrl}/trips/trash`)
  const trash = (await trashResponse.json()) as Array<{ expenses: ExpenseRecord[] }>
  assert.deepStrictEqual(trash[0]?.expenses, [TRIP_EXPENSE])

  const restore = await fetch(`${baseUrl}/trips/${FIXTURE.id}/restore`, { method: 'POST' })
  assert.equal(restore.status, 200)
  const restoredExpenses = await fetch(`${baseUrl}/expenses`)
  const restoredList = (await restoredExpenses.json()) as ExpenseRecord[]
  assert.deepStrictEqual(
    restoredList.filter((expense) => expense.id === TRIP_EXPENSE.id),
    [TRIP_EXPENSE],
  )
})

test('PUT /expenses rechaza un gasto nuevo con tripId de flete en papelera sin modificar datos', async (t) => {
  const { baseUrl } = await setupApi(t)

  assert.equal((await postTrip(baseUrl, ACTIVE_TRIP)).status, 201)
  assert.equal((await postTrip(baseUrl, FIXTURE)).status, 201)
  assert.equal(
    (await putExpenses(baseUrl, { expenses: [GENERAL_EXPENSE, TRIP_EXPENSE] })).status,
    200,
  )
  assert.equal((await fetch(`${baseUrl}/trips/${FIXTURE.id}`, { method: 'DELETE' })).status, 204)

  const staleExpense: ExpenseRecord = {
    ...TRIP_EXPENSE,
    id: 'gasto-stale',
    concept: 'Envio atrasado',
  }
  const response = await putExpenses(baseUrl, {
    expenses: [GENERAL_EXPENSE, staleExpense],
  })
  assert.equal(response.status, 404)
  assert.deepStrictEqual(await response.json(), {
    error: { message: 'Trip not found' },
  })

  const listedExpenses = await fetch(`${baseUrl}/expenses`)
  assert.deepStrictEqual(await listedExpenses.json(), [GENERAL_EXPENSE])
  const trashResponse = await fetch(`${baseUrl}/trips/trash`)
  const trash = (await trashResponse.json()) as Array<{ expenses: ExpenseRecord[] }>
  assert.deepStrictEqual(trash[0]?.expenses, [TRIP_EXPENSE])
})

test('PUT /expenses rechaza con 409 un id de gasto en papelera sin modificar datos', async (t) => {
  const { baseUrl } = await setupApi(t)

  assert.equal((await postTrip(baseUrl, ACTIVE_TRIP)).status, 201)
  assert.equal((await postTrip(baseUrl, FIXTURE)).status, 201)
  assert.equal(
    (await putExpenses(baseUrl, { expenses: [GENERAL_EXPENSE, TRIP_EXPENSE] })).status,
    200,
  )
  assert.equal((await fetch(`${baseUrl}/trips/${FIXTURE.id}`, { method: 'DELETE' })).status, 204)

  const response = await putExpenses(baseUrl, {
    expenses: [
      {
        ...TRIP_EXPENSE,
        tripId: 'flete-activo-2',
        concept: 'Reutilizar id en papelera',
      },
    ],
  })
  assert.equal(response.status, 409)
  assert.deepStrictEqual(await response.json(), {
    error: { message: 'Expense id belongs to another trip' },
  })

  const listedExpenses = await fetch(`${baseUrl}/expenses`)
  assert.deepStrictEqual(await listedExpenses.json(), [GENERAL_EXPENSE])
  const trashResponse = await fetch(`${baseUrl}/trips/trash`)
  const trash = (await trashResponse.json()) as Array<{ expenses: ExpenseRecord[] }>
  assert.deepStrictEqual(trash[0]?.expenses, [TRIP_EXPENSE])
})

test('POST /trips/:id/restore reubica sus gastos después de los activos sin colisionar posiciones', async (t) => {
  const { baseUrl, database } = await setupApi(t)
  const tripA = FIXTURE
  const tripB: TripRecord = { ...FIXTURE, id: 'flete-activo-2' }
  assert.equal((await postTrip(baseUrl, tripA)).status, 201)
  assert.equal((await postTrip(baseUrl, tripB)).status, 201)

  const a1: ExpenseRecord = { ...TRIP_EXPENSE, id: 'gasto-a-1', tripId: tripA.id }
  const a2: ExpenseRecord = {
    ...TRIP_EXPENSE,
    id: 'gasto-a-2',
    tripId: tripA.id,
    concept: 'Lavado',
    category: 'other',
  }
  const b1: ExpenseRecord = {
    ...TRIP_EXPENSE,
    id: 'gasto-b-1',
    tripId: tripB.id,
    concept: 'Estacionamiento',
  }
  assert.equal(
    (
      await putExpenses(baseUrl, {
        expenses: [GENERAL_EXPENSE, a1, a2, b1],
      })
    ).status,
    200,
  )
  assert.equal((await fetch(`${baseUrl}/trips/${tripA.id}`, { method: 'DELETE' })).status, 204)

  const newGeneral: ExpenseRecord = {
    ...GENERAL_EXPENSE,
    id: 'gasto-general-2',
    concept: 'Lavado',
  }
  const activeResponse = await putExpenses(baseUrl, {
    expenses: [GENERAL_EXPENSE, b1, newGeneral],
  })
  assert.equal(activeResponse.status, 200)
  assert.deepStrictEqual(await activeResponse.json(), [GENERAL_EXPENSE, b1, newGeneral])

  const restoreResponse = await fetch(`${baseUrl}/trips/${tripA.id}/restore`, {
    method: 'POST',
  })
  assert.equal(restoreResponse.status, 200)
  assert.deepStrictEqual(await restoreResponse.json(), tripA)

  const expected = [GENERAL_EXPENSE, b1, newGeneral, a1, a2]
  const listedExpenses = await fetch(`${baseUrl}/expenses`)
  assert.deepStrictEqual(await listedExpenses.json(), expected)

  const positionRows = await database.select().from(expenses)
  const positionsById = new Map(positionRows.map((row) => [row.id, row.position]))
  assert.deepStrictEqual(
    [...positionsById.entries()].sort(([left], [right]) => left.localeCompare(right)),
    [
      ['gasto-a-1', 3],
      ['gasto-a-2', 4],
      ['gasto-b-1', 1],
      ['gasto-general-1', 0],
      ['gasto-general-2', 2],
    ],
  )

  assert.equal((await fetch(`${baseUrl}/trips/${tripA.id}`, { method: 'DELETE' })).status, 204)
  const secondRestore = await fetch(`${baseUrl}/trips/${tripA.id}/restore`, {
    method: 'POST',
  })
  assert.equal(secondRestore.status, 200)
  assert.deepStrictEqual(await (await fetch(`${baseUrl}/expenses`)).json(), expected)

  const secondPositionRows = await database.select().from(expenses)
  assert.deepStrictEqual(
    secondPositionRows.map((row) => row.position).sort((left, right) => left - right),
    [0, 1, 2, 3, 4],
  )
})

test('la purga omite el borrado cuando otra transacción retiene el lock de gastos', async (t) => {
  const testDatabase = await createTestDatabase('test_trash_purge_lock')
  const lockDatabase = await createTestDatabase('test_trash_purge_lock_holder')
  t.after(async () => {
    await testDatabase.drop()
    await lockDatabase.drop()
  })

  const now = new Date('2026-12-31T12:00:00.000Z')
  await saveTrip(testDatabase.database, OWNER, { ...FIXTURE_CORE, id: 'flete-bloqueado' })
  assert.equal(
    await trashTrip(testDatabase.database, OWNER, 'flete-bloqueado', '2026-11-30T12:00:00.000Z'),
    true,
  )

  const skippedCount = await lockDatabase.database.transaction(async (transaction) => {
    await lockExpenseWrites(transaction)
    return purgeExpiredTrash(testDatabase.database, now)
  })
  assert.equal(skippedCount, 0)
  assert.deepStrictEqual(
    (await listTrashTrips(testDatabase.database, OWNER)).map((trip) => trip.id),
    ['flete-bloqueado'],
  )

  assert.equal(await purgeExpiredTrash(testDatabase.database, now), 1)
  assert.deepStrictEqual(await listTrashTrips(testDatabase.database, OWNER), [])
})

test('listTrashTrips lee fletes e hijos de una instantánea consistente ante un restore concurrente', async (t) => {
  const testDatabase = await createTestDatabase('test_trash_snapshot')
  t.after(async () => {
    await testDatabase.drop()
  })

  const database = testDatabase.database
  const tripId = 'flete-snapshot'
  await saveTrip(database, OWNER, {
    ...FIXTURE_CORE,
    id: tripId,
    fuelLoads: [{ id: 'carga-snapshot', odometer: 100, liters: 10, amount: 1000 }],
    advances: [{ id: 'abono-snapshot', date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: 500 }],
  })
  const expense: ExpenseRecord = {
    ...TRIP_EXPENSE,
    id: 'gasto-snapshot',
    tripId,
  }
  await replaceAllExpenses(database, OWNER, [expense])
  assert.equal(await trashTrip(database, OWNER, tripId, '2026-03-15T10:00:00.000Z'), true)

  const schemaRows = (await database.execute(
    sql`select current_schema() as schema`,
  )) as unknown as Array<{ schema?: unknown }>
  const schema = schemaRows[0]?.schema
  assert.ok(typeof schema === 'string' && schema !== '')

  const secondClient = createDatabaseClient(
    parseDatabaseEnv({ ...process.env, NODE_ENV: 'test' }),
    { max: 1, onnotice: () => {} },
  )
  t.after(async () => {
    await secondClient.end({ timeout: 5 })
  })
  await secondClient.unsafe(`SET search_path TO "${schema.replaceAll('"', '""')}"`)
  const secondDatabase = drizzle(secondClient)

  let triggered = false
  let restored = false
  const triggerRestore = async (): Promise<void> => {
    if (triggered) return
    triggered = true
    const restoredTrip = await restoreTrip(secondDatabase, OWNER, tripId)
    assert.notEqual(restoredTrip, null)
    restored = true
  }

  const wrapBuilder = (builder: object): unknown =>
    new Proxy(builder, {
      get(target, property, receiver) {
        const value = Reflect.get(target, property, receiver)
        if (property === 'then' && typeof value === 'function') {
          const originalThen = value.bind(target) as (
            onFulfilled?: (rows: unknown) => unknown,
            onRejected?: (error: unknown) => unknown,
          ) => unknown
          return (
            onFulfilled?: (rows: unknown) => unknown,
            onRejected?: (error: unknown) => unknown,
          ) =>
            originalThen(async (rows) => {
              await triggerRestore()
              return onFulfilled === undefined ? rows : onFulfilled(rows)
            }, onRejected)
        }
        if (typeof value === 'function') {
          return (...args: unknown[]) => wrapBuilder(value.apply(target, args) as object)
        }
        return value
      },
    })

  const wrapSession = <T extends object>(session: T): T =>
    new Proxy(session, {
      get(target, property, receiver) {
        const value = Reflect.get(target, property, receiver)
        if (property === 'select' && typeof value === 'function') {
          return (...args: unknown[]) => wrapBuilder(value.apply(target, args) as object)
        }
        if (property === 'transaction' && typeof value === 'function') {
          return (
            callback: (transaction: object) => Promise<unknown>,
            config?: unknown,
          ) =>
            value.call(
              target,
              (transaction: object) => callback(wrapSession(transaction)),
              config,
            )
        }
        return typeof value === 'function' ? value.bind(target) : value
      },
    })

  const instrumented = wrapSession(database) as typeof database
  const listed = await listTrashTrips(instrumented, OWNER)

  assert.equal(restored, true)
  assert.deepStrictEqual(listed.map((trip) => trip.id), [tripId])
  assert.deepStrictEqual(listed[0]?.expenses, [expense])
  assert.equal(listed[0]?.fuelLoads.length, 1)
  assert.equal(listed[0]?.advances.length, 1)
  assert.deepStrictEqual(await listTrashTrips(database, OWNER), [])
})

test('la purga automática conserva 29 días y borra 30 y 31 días con cascada de hijos', async (t) => {
  const testDatabase = await createTestDatabase('test_trash_purge')
  t.after(async () => {
    await testDatabase.drop()
  })
  const database = testDatabase.database
  const now = new Date('2026-12-31T12:00:00.000Z')

  const seedTrashedTrip = async (
    id: string,
    deletedAt: string,
  ): Promise<ExpenseRecord> => {
    await saveTrip(database, OWNER, {
      ...FIXTURE_CORE,
      id,
      fuelLoads: [{ id: `${id}-carga`, odometer: 100, liters: 10, amount: 1000 }],
      advances: [{ id: `${id}-abono`, date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: 500 }],
    })
    const expense: ExpenseRecord = {
      ...TRIP_EXPENSE,
      id: `${id}-gasto`,
      tripId: id,
      concept: `Gasto ${id}`,
    }
    await replaceAllExpenses(database, OWNER, [expense])
    assert.equal(await trashTrip(database, OWNER, id, deletedAt), true)
    return expense
  }

  const keptExpense = await seedTrashedTrip('flete-29-dias', '2026-12-02T12:00:00.000Z')
  await seedTrashedTrip('flete-30-dias', '2026-12-01T12:00:00.000Z')
  await seedTrashedTrip('flete-31-dias', '2026-11-30T12:00:00.000Z')

  const purgedCount = await purgeExpiredTrash(database, now)
  assert.equal(purgedCount, 2)

  const remainingTrash = await listTrashTrips(database, OWNER)
  assert.deepStrictEqual(
    remainingTrash.map((trip) => trip.id),
    ['flete-29-dias'],
  )
  assert.deepStrictEqual(remainingTrash[0]?.expenses, [keptExpense])

  const remainingExpenses = await listExpenses(database, OWNER)
  assert.deepStrictEqual(remainingExpenses, [])

  const storedTrips = await database.select().from(trips)
  const storedLoads = await database.select().from(fuelLoads)
  const storedAdvances = await database.select().from(advances)
  const storedExpenses = await database.select().from(expenses)
  assert.deepStrictEqual(
    storedTrips.map((trip) => trip.id),
    ['flete-29-dias'],
  )
  assert.deepStrictEqual(
    storedLoads.map((load) => load.tripId),
    ['flete-29-dias'],
  )
  assert.deepStrictEqual(
    storedAdvances.map((advance) => advance.tripId),
    ['flete-29-dias'],
  )
  assert.deepStrictEqual(
    storedExpenses.map((expense) => expense.id),
    [keptExpense.id],
  )
})

const FIXTURE_CORE = {
  id: 'flete-core',
  updatedAt: '2026-03-14T10:00:00.000Z',
  date: '2026-03-14',
  deliveryDate: '2026-03-15',
  freightValue: null,
  guide: 'GR-4821',
  origin: 'Rosario',
  destination: 'Cordoba',
  product: 'Soja',
  weight: 1250.5,
  startOdometer: 104200.25,
  endOdometer: 104518.75,
  departure: '08:15',
  arrival: '13:40',
  notes: 'Descarga en playa 3',
}


test('el estado de pago de créditos se oculta con el flete en papelera y vuelve al restaurar', async (t) => {
  const { baseUrl } = await setupApi(t)
  const paidAt = '2026-03-15T10:00:00.000Z'

  assert.equal((await postTrip(baseUrl, FIXTURE)).status, 201)
  const paid = await fetch(`${baseUrl}/trips/${FIXTURE.id}/fuel-loads/carga-1/credit`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paid: true, paidAt }),
  })
  assert.equal(paid.status, 200)

  const deleted = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, { method: 'DELETE' })
  assert.equal(deleted.status, 204)

  const active = await fetch(`${baseUrl}/trips/${FIXTURE.id}`)
  assert.equal(active.status, 404)
  const listedActive = await fetch(`${baseUrl}/trips`)
  assert.deepStrictEqual(await listedActive.json(), [])

  const trashResponse = await fetch(`${baseUrl}/trips/trash`)
  assert.equal(trashResponse.status, 200)
  const trash = (await trashResponse.json()) as Array<{
    id: string
    fuelLoads: Array<{ id: string; creditPaid: boolean; creditPaidAt: string | null }>
  }>
  assert.equal(trash[0]?.fuelLoads[0]?.creditPaid, true)
  assert.equal(trash[0]?.fuelLoads[0]?.creditPaidAt, paidAt)

  const restored = await fetch(`${baseUrl}/trips/${FIXTURE.id}/restore`, { method: 'POST' })
  assert.equal(restored.status, 200)
  const restoredTrip = (await restored.json()) as {
    fuelLoads: Array<{ creditPaid: boolean; creditPaidAt: string | null }>
  }
  assert.equal(restoredTrip.fuelLoads[0]?.creditPaid, true)
  assert.equal(restoredTrip.fuelLoads[0]?.creditPaidAt, paidAt)
})
