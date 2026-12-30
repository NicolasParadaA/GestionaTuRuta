import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { createApp } from '../../src/app.js'
import type { ExpenseRecord } from '../../src/features/fletes/expenseRepository.js'
import {
  listExpenses,
  replaceAllExpenses,
} from '../../src/features/fletes/expenseRepository.js'
import { expenses } from '../../src/features/fletes/expenseSchema.js'
import type { TripRecord } from '../../src/features/fletes/tripMappers.js'
import { saveTrip } from '../../src/features/fletes/tripRepository.js'
import {
  listTrashTrips,
  purgeExpiredTrash,
  trashTrip,
} from '../../src/features/fletes/tripTrashRepository.js'
import { advances, fuelLoads, trips } from '../../src/features/fletes/tripSchema.js'
import {
  installTestAuthEnv,
  loginTestUser,
  seedTestUser,
  TEST_AUTH_EMAIL,
  TEST_AUTH_PASSWORD,
  TEST_AUTH_USER_ID,
} from '../support/auth.js'
import { createTestDatabase } from '../support/testDatabase.js'
import { startTestServer } from '../support/testServer.js'

installTestAuthEnv()

const USER_A = TEST_AUTH_USER_ID
const USER_B = 'test-user-conductor-b'
const EMAIL_B = 'conductor-b@example.test'
const PASSWORD_B = 'otra-clave-de-prueba'

const TRIP_NOT_FOUND = { error: { message: 'Trip not found' } }
const TRIP_ALREADY_EXISTS = { error: { message: 'Trip already exists' } }
const EXPENSE_CONFLICT = {
  error: { message: 'Expense id belongs to another trip' },
}

function makeTrip(id: string, overrides: Partial<TripRecord> = {}): TripRecord {
  return {
    id,
    updatedAt: '2026-03-14T10:00:00.000Z',
    date: '2026-03-14',
    deliveryDate: '2026-03-15',
    freightValue: 1000000,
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
    finished: false,
    fuelLoads: [],
    advances: [],
    ...overrides,
  }
}

function makeExpense(
  id: string,
  tripId: string | null,
  overrides: Partial<ExpenseRecord> = {},
): ExpenseRecord {
  return {
    id,
    tripId,
    date: '2026-03-14',
    concept: 'Gasto',
    amount: 1000,
    category: 'other',
    needsReview: false,
    ...overrides,
  }
}

async function apiFetch(
  baseUrl: string,
  cookie: string,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set('Cookie', cookie)
  if (init.body !== undefined) headers.set('Content-Type', 'application/json')
  return fetch(`${baseUrl}${path}`, { ...init, headers })
}

async function setupIsolation(t: TestContext) {
  const testDatabase = await createTestDatabase('test_owner_isolation')
  const database = testDatabase.database
  await seedTestUser(database, {
    id: USER_B,
    email: EMAIL_B,
    password: PASSWORD_B,
  })
  const server = await startTestServer(createApp(database))
  t.after(async () => {
    await server.close()
    await testDatabase.drop()
  })

  const cookieA = await loginTestUser(server.baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
  const cookieB = await loginTestUser(server.baseUrl, EMAIL_B, PASSWORD_B)
  return { baseUrl: server.baseUrl, database, cookieA, cookieB }
}

async function createTrip(
  baseUrl: string,
  cookie: string,
  trip: TripRecord,
): Promise<TripRecord> {
  const response = await apiFetch(baseUrl, cookie, '/trips', {
    method: 'POST',
    body: JSON.stringify(trip),
  })
  assert.equal(response.status, 201)
  return (await response.json()) as TripRecord
}

async function putExpenses(
  baseUrl: string,
  cookie: string,
  body: unknown,
): Promise<Response> {
  return apiFetch(baseUrl, cookie, '/expenses', {
    method: 'PUT',
    body: JSON.stringify(body),
  })
}

async function listTripsJson(baseUrl: string, cookie: string): Promise<TripRecord[]> {
  const response = await apiFetch(baseUrl, cookie, '/trips')
  assert.equal(response.status, 200)
  return (await response.json()) as TripRecord[]
}

async function listExpensesJson(baseUrl: string, cookie: string): Promise<ExpenseRecord[]> {
  const response = await apiFetch(baseUrl, cookie, '/expenses')
  assert.equal(response.status, 200)
  return (await response.json()) as ExpenseRecord[]
}

test('cada usuario parte de listas vacías, descarta userId del payload y no ve datos ajenos', async (t) => {
  const { baseUrl, database, cookieA, cookieB } = await setupIsolation(t)

  assert.deepStrictEqual(await listTripsJson(baseUrl, cookieA), [])
  assert.deepStrictEqual(await listTripsJson(baseUrl, cookieB), [])
  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieA), [])
  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieB), [])

  const tripA = makeTrip('flete-a-1')
  const createdTripResponse = await apiFetch(baseUrl, cookieA, '/trips', {
    method: 'POST',
    body: JSON.stringify({ ...tripA, userId: USER_B }),
  })
  assert.equal(createdTripResponse.status, 201)
  const createdTrip = (await createdTripResponse.json()) as Record<string, unknown>
  assert.deepStrictEqual(createdTrip, tripA)
  assert.equal('userId' in createdTrip, false)

  const generalA = makeExpense('gasto-general-a', tripA.id)
  const createdExpenseResponse = await putExpenses(baseUrl, cookieA, {
    expenses: [{ ...generalA, userId: USER_B }],
  })
  assert.equal(createdExpenseResponse.status, 200)
  const createdExpenses = (await createdExpenseResponse.json()) as Array<Record<string, unknown>>
  assert.deepStrictEqual(createdExpenses, [generalA])
  assert.equal('userId' in (createdExpenses[0] ?? {}), false)

  const [storedTrip] = await database.select().from(trips)
  const [storedExpense] = await database.select().from(expenses)
  assert.equal(storedTrip?.userId, USER_A)
  assert.equal(storedExpense?.userId, USER_A)

  assert.deepStrictEqual(await listTripsJson(baseUrl, cookieB), [])
  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieB), [])

  const rejected: Array<{ response: Response; body: unknown }> = []
  rejected.push({
    response: await apiFetch(baseUrl, cookieB, `/trips/${tripA.id}`),
    body: TRIP_NOT_FOUND,
  })
  rejected.push({
    response: await apiFetch(baseUrl, cookieB, `/trips/${tripA.id}`, {
      method: 'PUT',
      body: JSON.stringify({ ...tripA, notes: 'Intento ajeno' }),
    }),
    body: TRIP_NOT_FOUND,
  })
  rejected.push({
    response: await apiFetch(baseUrl, cookieB, `/trips/${tripA.id}/finished`, {
      method: 'PUT',
      body: JSON.stringify({ finished: true }),
    }),
    body: TRIP_NOT_FOUND,
  })
  rejected.push({
    response: await apiFetch(
      baseUrl,
      cookieB,
      `/trips/${tripA.id}/fuel-loads/carga-ajena/credit`,
      {
        method: 'PUT',
        body: JSON.stringify({ paid: true, paidAt: '2026-03-15T10:00:00.000Z' }),
      },
    ),
    body: TRIP_NOT_FOUND,
  })
  rejected.push({
    response: await apiFetch(baseUrl, cookieB, `/trips/${tripA.id}`, { method: 'DELETE' }),
    body: TRIP_NOT_FOUND,
  })
  rejected.push({
    response: await apiFetch(baseUrl, cookieB, `/trips/${tripA.id}/restore`, {
      method: 'POST',
    }),
    body: TRIP_NOT_FOUND,
  })
  rejected.push({
    response: await apiFetch(baseUrl, cookieB, `/trips/${tripA.id}/permanent`, {
      method: 'DELETE',
    }),
    body: TRIP_NOT_FOUND,
  })

  for (const { response, body } of rejected) {
    assert.equal(response.status, 404)
    assert.deepStrictEqual(await response.json(), body)
  }

  assert.deepStrictEqual(await listTripsJson(baseUrl, cookieA), [tripA])
  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieA), [generalA])
  assert.deepStrictEqual(await listTripsJson(baseUrl, cookieB), [])
  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieB), [])

  const tripAfter = await database.select().from(trips)
  const expenseAfter = await database.select().from(expenses)
  assert.equal(tripAfter.length, 1)
  assert.equal(tripAfter[0]?.userId, USER_A)
  assert.equal(tripAfter[0]?.notes, tripA.notes)
  assert.equal(tripAfter[0]?.finished, false)
  assert.equal(tripAfter[0]?.deletedAt, null)
  assert.equal(expenseAfter.length, 1)
  assert.equal(expenseAfter[0]?.userId, USER_A)
})

test('papelera, restauración y borrado permanente quedan acotados al dueño', async (t) => {
  const { baseUrl, database, cookieA, cookieB } = await setupIsolation(t)

  const tripA = makeTrip('flete-a-trash')
  const tripB = makeTrip('flete-b-trash', { notes: 'Flete B' })
  const tripAKeeper = makeTrip('flete-a-keeper')
  const tripBKeeper = makeTrip('flete-b-keeper')
  await createTrip(baseUrl, cookieA, tripA)
  await createTrip(baseUrl, cookieA, tripAKeeper)
  await createTrip(baseUrl, cookieB, tripB)
  await createTrip(baseUrl, cookieB, tripBKeeper)

  const generalA = makeExpense('gasto-general-a', tripAKeeper.id)
  const tripExpenseA = makeExpense('gasto-a-trashed', tripA.id)
  const generalB = makeExpense('gasto-general-b', tripBKeeper.id)
  const tripExpenseB = makeExpense('gasto-b-trashed', tripB.id)
  assert.equal(
    (await putExpenses(baseUrl, cookieA, { expenses: [generalA, tripExpenseA] })).status,
    200,
  )
  assert.equal(
    (await putExpenses(baseUrl, cookieB, { expenses: [generalB, tripExpenseB] })).status,
    200,
  )

  assert.equal(
    (await apiFetch(baseUrl, cookieA, `/trips/${tripA.id}`, { method: 'DELETE' })).status,
    204,
  )
  assert.equal(
    (await apiFetch(baseUrl, cookieB, `/trips/${tripB.id}`, { method: 'DELETE' })).status,
    204,
  )

  const trashA = (await (
    await apiFetch(baseUrl, cookieA, '/trips/trash')
  ).json()) as Array<{ id: string; expenses: ExpenseRecord[] }>
  const trashB = (await (
    await apiFetch(baseUrl, cookieB, '/trips/trash')
  ).json()) as Array<{ id: string; expenses: ExpenseRecord[] }>
  assert.deepStrictEqual(trashA.map((trip) => trip.id), [tripA.id])
  assert.deepStrictEqual(trashA[0]?.expenses, [tripExpenseA])
  assert.deepStrictEqual(trashB.map((trip) => trip.id), [tripB.id])
  assert.deepStrictEqual(trashB[0]?.expenses, [tripExpenseB])

  const crossUserCalls = [
    await apiFetch(baseUrl, cookieB, `/trips/${tripA.id}`, { method: 'DELETE' }),
    await apiFetch(baseUrl, cookieB, `/trips/${tripA.id}/restore`, { method: 'POST' }),
    await apiFetch(baseUrl, cookieB, `/trips/${tripA.id}/permanent`, { method: 'DELETE' }),
  ]
  for (const response of crossUserCalls) {
    assert.equal(response.status, 404)
    assert.deepStrictEqual(await response.json(), TRIP_NOT_FOUND)
  }

  const conflictPost = await apiFetch(baseUrl, cookieB, '/trips', {
    method: 'POST',
    body: JSON.stringify(tripA),
  })
  assert.equal(conflictPost.status, 409)
  assert.deepStrictEqual(await conflictPost.json(), TRIP_ALREADY_EXISTS)

  const trashAfterRejected = (await (
    await apiFetch(baseUrl, cookieA, '/trips/trash')
  ).json()) as Array<{ id: string; deletedAt: string; expenses: ExpenseRecord[] }>
  assert.equal(trashAfterRejected.length, 1)
  assert.equal(trashAfterRejected[0]?.id, tripA.id)
  assert.deepStrictEqual(trashAfterRejected[0]?.expenses, [tripExpenseA])
  assert.equal(typeof trashAfterRejected[0]?.deletedAt, 'string')

  const restored = await apiFetch(baseUrl, cookieA, `/trips/${tripA.id}/restore`, {
    method: 'POST',
  })
  assert.equal(restored.status, 200)
  assert.deepStrictEqual(await restored.json(), tripA)

  assert.equal(
    (await apiFetch(baseUrl, cookieB, `/trips/${tripA.id}/permanent`, {
      method: 'DELETE',
    })).status,
    404,
  )
  const bPermanent = await apiFetch(baseUrl, cookieB, `/trips/${tripB.id}/permanent`, {
    method: 'DELETE',
  })
  assert.equal(bPermanent.status, 204)

  assert.deepStrictEqual(await listTripsJson(baseUrl, cookieA), [tripAKeeper, tripA])
  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieA), [generalA, tripExpenseA])
  assert.deepStrictEqual(await listTripsJson(baseUrl, cookieB), [tripBKeeper])
  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieB), [generalB])
  assert.deepStrictEqual(await listTrashTrips(database, USER_A), [])
  assert.deepStrictEqual(await listTrashTrips(database, USER_B), [])
  assert.equal((await database.select().from(expenses)).length, 3)
})

test('gastos ajenos no se roban, no se adjuntan a fletes ajenos y los ocultos quedan intactos', async (t) => {
  const { baseUrl, database, cookieA, cookieB } = await setupIsolation(t)

  const tripA = makeTrip('flete-a-exp')
  const tripB = makeTrip('flete-b-exp')
  const tripBKeeper = makeTrip('flete-b-exp-keeper')
  await createTrip(baseUrl, cookieA, tripA)
  await createTrip(baseUrl, cookieB, tripB)
  await createTrip(baseUrl, cookieB, tripBKeeper)

  const generalA = makeExpense('gasto-general-a', tripA.id)
  const tripExpenseA = makeExpense('gasto-a-1', tripA.id)
  const generalB = makeExpense('gasto-general-b', tripBKeeper.id)
  const tripExpenseB = makeExpense('gasto-b-1', tripB.id)
  assert.equal(
    (await putExpenses(baseUrl, cookieA, { expenses: [generalA, tripExpenseA] })).status,
    200,
  )
  assert.equal(
    (await putExpenses(baseUrl, cookieB, { expenses: [generalB, tripExpenseB] })).status,
    200,
  )

  const attachToForeignTrip = await putExpenses(baseUrl, cookieA, {
    expenses: [makeExpense('intruso-flete-b', tripB.id)],
  })
  assert.equal(attachToForeignTrip.status, 404)
  assert.deepStrictEqual(await attachToForeignTrip.json(), TRIP_NOT_FOUND)

  const replaceForeignTrip = await apiFetch(
    baseUrl,
    cookieA,
    `/trips/${tripB.id}/expenses`,
    {
      method: 'PUT',
      body: JSON.stringify({ expenses: [makeExpense('intruso-2', null)] }),
    },
  )
  assert.equal(replaceForeignTrip.status, 404)
  assert.deepStrictEqual(await replaceForeignTrip.json(), TRIP_NOT_FOUND)

  const stealTripExpense = await putExpenses(baseUrl, cookieA, {
    expenses: [{ ...tripExpenseB, tripId: tripA.id, concept: 'Robado' }],
  })
  assert.equal(stealTripExpense.status, 409)
  assert.deepStrictEqual(await stealTripExpense.json(), EXPENSE_CONFLICT)

  const stealForTrip = await apiFetch(baseUrl, cookieA, `/trips/${tripA.id}/expenses`, {
    method: 'PUT',
    body: JSON.stringify({
      expenses: [{ ...tripExpenseB, concept: 'Robado por ruta' }],
    }),
  })
  assert.equal(stealForTrip.status, 409)
  assert.deepStrictEqual(await stealForTrip.json(), EXPENSE_CONFLICT)

  const stealGeneral = await putExpenses(baseUrl, cookieA, {
    expenses: [{ ...generalB, concept: 'Robado general' }],
  })
  assert.equal(stealGeneral.status, 409)
  assert.deepStrictEqual(await stealGeneral.json(), EXPENSE_CONFLICT)

  const removeForeignId = await putExpenses(baseUrl, cookieA, {
    expenses: [],
    removed: [tripExpenseB.id, generalB.id],
  })
  assert.equal(removeForeignId.status, 200)
  assert.deepStrictEqual(await removeForeignId.json(), [generalA, tripExpenseA])

  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieA), [generalA, tripExpenseA])
  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieB), [generalB, tripExpenseB])
  const storedBeforeTrash = await database.select().from(expenses)
  assert.deepStrictEqual(
    storedBeforeTrash.find((row) => row.id === tripExpenseB.id)?.concept,
    tripExpenseB.concept,
  )

  const finishB = await apiFetch(baseUrl, cookieB, `/trips/${tripB.id}/finished`, {
    method: 'PUT',
    body: JSON.stringify({ finished: true }),
  })
  assert.equal(finishB.status, 200)

  const attachToFinishedForeign = await putExpenses(baseUrl, cookieA, {
    expenses: [makeExpense('intruso-finish', tripB.id)],
  })
  assert.equal(attachToFinishedForeign.status, 404)
  assert.deepStrictEqual(await attachToFinishedForeign.json(), TRIP_NOT_FOUND)

  const replaceFinishedForeign = await apiFetch(
    baseUrl,
    cookieA,
    `/trips/${tripB.id}/expenses`,
    {
      method: 'PUT',
      body: JSON.stringify({ expenses: [] }),
    },
  )
  assert.equal(replaceFinishedForeign.status, 404)
  assert.deepStrictEqual(await replaceFinishedForeign.json(), TRIP_NOT_FOUND)

  assert.equal(
    (await apiFetch(baseUrl, cookieB, `/trips/${tripB.id}/finished`, {
      method: 'PUT',
      body: JSON.stringify({ finished: false }),
    })).status,
    200,
  )
  assert.equal(
    (await apiFetch(baseUrl, cookieB, `/trips/${tripB.id}`, { method: 'DELETE' })).status,
    204,
  )

  const hiddenSteal = await putExpenses(baseUrl, cookieA, {
    expenses: [{ ...tripExpenseB, tripId: tripA.id, concept: 'Robar oculto' }],
  })
  assert.equal(hiddenSteal.status, 409)
  assert.deepStrictEqual(await hiddenSteal.json(), EXPENSE_CONFLICT)

  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieA), [generalA, tripExpenseA])
  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieB), [generalB])
  const trashB = (await (
    await apiFetch(baseUrl, cookieB, '/trips/trash')
  ).json()) as Array<{ expenses: ExpenseRecord[] }>
  assert.deepStrictEqual(trashB[0]?.expenses, [tripExpenseB])
  assert.deepStrictEqual(
    (await database.select().from(expenses)).find((row) => row.id === tripExpenseB.id)
      ?.concept,
    tripExpenseB.concept,
  )

  const restoreB = await apiFetch(baseUrl, cookieB, `/trips/${tripB.id}/restore`, {
    method: 'POST',
  })
  assert.equal(restoreB.status, 200)
  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieB), [
    generalB,
    tripExpenseB,
  ])
})

test('orden y posiciones máximas se calculan por usuario en restore y reemplazo por flete', async (t) => {
  const { baseUrl, database, cookieA, cookieB } = await setupIsolation(t)

  const tripA = makeTrip('flete-a-pos')
  const tripA2 = makeTrip('flete-a-pos-2')
  const tripAKeeper = makeTrip('flete-a-pos-keeper')
  const tripB = makeTrip('flete-b-pos')
  await createTrip(baseUrl, cookieA, tripA)
  await createTrip(baseUrl, cookieA, tripA2)
  await createTrip(baseUrl, cookieA, tripAKeeper)
  await createTrip(baseUrl, cookieB, tripB)

  const generalA = makeExpense('gasto-general-a', tripAKeeper.id)
  const a1 = makeExpense('gasto-a-pos-1', tripA.id)
  const a2 = makeExpense('gasto-a-pos-2', tripA.id)
  assert.equal(
    (await putExpenses(baseUrl, cookieA, { expenses: [generalA, a1, a2] })).status,
    200,
  )

  const bExpenses = [
    makeExpense('gasto-b-pos-0', tripB.id),
    makeExpense('gasto-b-pos-1', tripB.id),
    makeExpense('gasto-b-pos-2', tripB.id),
    makeExpense('gasto-b-pos-3', tripB.id),
  ]
  assert.equal(
    (await putExpenses(baseUrl, cookieB, { expenses: bExpenses })).status,
    200,
  )

  assert.equal(
    (await apiFetch(baseUrl, cookieA, `/trips/${tripA.id}`, { method: 'DELETE' })).status,
    204,
  )
  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieA), [generalA])
  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieB), bExpenses)

  const restored = await apiFetch(baseUrl, cookieA, `/trips/${tripA.id}/restore`, {
    method: 'POST',
  })
  assert.equal(restored.status, 200)
  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieA), [generalA, a1, a2])
  assert.deepStrictEqual(await listExpensesJson(baseUrl, cookieB), bExpenses)

  const rowsAfterRestore = await database.select().from(expenses)
  const positionsById = new Map(rowsAfterRestore.map((row) => [row.id, row.position]))
  assert.deepStrictEqual(
    ['gasto-general-a', 'gasto-a-pos-1', 'gasto-a-pos-2'].map((id) => positionsById.get(id)),
    [0, 1, 2],
  )
  assert.deepStrictEqual(
    bExpenses.map((expense) => positionsById.get(expense.id)),
    [0, 1, 2, 3],
  )

  const newA2 = makeExpense('gasto-a-pos-3', tripA2.id)
  const replaceA2 = await apiFetch(baseUrl, cookieA, `/trips/${tripA2.id}/expenses`, {
    method: 'PUT',
    body: JSON.stringify({ expenses: [newA2] }),
  })
  assert.equal(replaceA2.status, 200)
  assert.deepStrictEqual(await replaceA2.json(), [generalA, a1, a2, { ...newA2, tripId: tripA2.id }])

  const rowsAfterReplace = await database.select().from(expenses)
  const positionsAfterReplace = new Map(
    rowsAfterReplace.map((row) => [row.id, row.position]),
  )
  assert.equal(positionsAfterReplace.get(newA2.id), 3)
  assert.deepStrictEqual(
    bExpenses.map((expense) => positionsAfterReplace.get(expense.id)),
    [0, 1, 2, 3],
  )
  assert.deepStrictEqual(
    ['gasto-general-a', 'gasto-a-pos-1', 'gasto-a-pos-2'].map((id) =>
      positionsAfterReplace.get(id),
    ),
    [0, 1, 2],
  )
})

test('purgeExpiredTrash limpia la papelera vencida de todos los usuarios y conserva el resto', async (t) => {
  const testDatabase = await createTestDatabase('test_owner_purge')
  const database = testDatabase.database
  await seedTestUser(database, {
    id: USER_B,
    email: EMAIL_B,
    password: PASSWORD_B,
  })
  t.after(async () => {
    await testDatabase.drop()
  })
  const now = new Date('2026-12-31T12:00:00.000Z')
  const expiredAt = '2026-11-30T12:00:00.000Z'
  const recentAt = '2026-12-20T12:00:00.000Z'

  const seed = async (
    ownerId: string,
    id: string,
    deletedAt: string | null,
  ): Promise<ExpenseRecord> => {
    await saveTrip(database, ownerId, {
      ...makeTrip(id),
      fuelLoads: [
        {
          id: `${id}-carga`,
          odometer: 100,
          liters: 10,
          amount: 1000,
          paymentMethod: 'shell',
          fuelDate: '2026-03-14',
          fuelGuide: `G-${id}`,
          creditPaid: false,
          creditPaidAt: null,
        },
      ],
      advances: [{ id: `${id}-abono`, date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: 500 }],
    })
    const expense = makeExpense(`${id}-gasto`, id)
    await replaceAllExpenses(database, ownerId, [expense])
    if (deletedAt !== null) {
      assert.equal(await trashTrip(database, ownerId, id, deletedAt), true)
    }
    return expense
  }

  await seed(USER_A, 'flete-a-vencido', expiredAt)
  await seed(USER_B, 'flete-b-vencido', expiredAt)
  await seed(USER_A, 'flete-a-reciente', recentAt)
  await seed(USER_B, 'flete-b-reciente', recentAt)
  await seed(USER_A, 'flete-a-activo', null)
  await seed(USER_B, 'flete-b-activo', null)

  assert.equal(await purgeExpiredTrash(database, now), 2)

  assert.deepStrictEqual(
    (await listTrashTrips(database, USER_A)).map((trip) => trip.id),
    ['flete-a-reciente'],
  )
  assert.deepStrictEqual(
    (await listTrashTrips(database, USER_B)).map((trip) => trip.id),
    ['flete-b-reciente'],
  )
  assert.deepStrictEqual(
    (await listExpenses(database, USER_A)).map((expense) => expense.id),
    ['flete-a-activo-gasto'],
  )
  assert.deepStrictEqual(
    (await listExpenses(database, USER_B)).map((expense) => expense.id),
    ['flete-b-activo-gasto'],
  )

  const storedTrips = await database.select().from(trips)
  assert.deepStrictEqual(
    storedTrips.map((trip) => trip.id).sort(),
    ['flete-a-activo', 'flete-a-reciente', 'flete-b-activo', 'flete-b-reciente'],
  )
  assert.deepStrictEqual(
    (await database.select().from(fuelLoads)).map((load) => load.tripId).sort(),
    ['flete-a-activo', 'flete-a-reciente', 'flete-b-activo', 'flete-b-reciente'],
  )
  assert.deepStrictEqual(
    (await database.select().from(advances)).map((advance) => advance.tripId).sort(),
    ['flete-a-activo', 'flete-a-reciente', 'flete-b-activo', 'flete-b-reciente'],
  )
  assert.deepStrictEqual(
    (await database.select().from(expenses)).map((expense) => expense.id).sort(),
    [
      'flete-a-activo-gasto',
      'flete-a-reciente-gasto',
      'flete-b-activo-gasto',
      'flete-b-reciente-gasto',
    ],
  )
})


test('el estado Pagado de créditos queda aislado por dueño y por flete', async (t) => {
  const { baseUrl, database, cookieA, cookieB } = await setupIsolation(t)
  const paidAt = '2026-03-15T10:00:00.000Z'
  const load = {
    id: 'carga-credito-a',
    odometer: 100,
    liters: 10,
    amount: 1000,
    paymentMethod: 'shell',
    fuelDate: '2026-03-14',
    fuelGuide: 'G-CREDIT-A',
    creditPaid: false,
    creditPaidAt: null,
  }
  const tripA = makeTrip('flete-credito-a', { fuelLoads: [load] })
  const tripB = makeTrip('flete-credito-b')
  await createTrip(baseUrl, cookieA, tripA)
  await createTrip(baseUrl, cookieB, tripB)

  const foreign = await apiFetch(
    baseUrl,
    cookieB,
    `/trips/${tripA.id}/fuel-loads/${load.id}/credit`,
    {
      method: 'PUT',
      body: JSON.stringify({ paid: true, paidAt }),
    },
  )
  assert.equal(foreign.status, 404)
  assert.deepStrictEqual(await foreign.json(), TRIP_NOT_FOUND)

  const wrongTrip = await apiFetch(
    baseUrl,
    cookieB,
    `/trips/${tripB.id}/fuel-loads/${load.id}/credit`,
    {
      method: 'PUT',
      body: JSON.stringify({ paid: true, paidAt }),
    },
  )
  assert.equal(wrongTrip.status, 404)
  assert.deepStrictEqual(await wrongTrip.json(), {
    error: { message: 'Fuel load not found' },
  })

  assert.deepStrictEqual(await listTripsJson(baseUrl, cookieA), [tripA])
  const paid = await apiFetch(
    baseUrl,
    cookieA,
    `/trips/${tripA.id}/fuel-loads/${load.id}/credit`,
    {
      method: 'PUT',
      body: JSON.stringify({ paid: true, paidAt }),
    },
  )
  assert.equal(paid.status, 200)
  const paidTrip = (await paid.json()) as TripRecord
  assert.equal(paidTrip.fuelLoads[0]?.creditPaid, true)
  assert.equal(paidTrip.fuelLoads[0]?.creditPaidAt, paidAt)
  assert.deepStrictEqual(await listTripsJson(baseUrl, cookieB), [tripB])

  const stored = await database.select().from(fuelLoads)
  assert.equal(stored.find((row) => row.id === load.id)?.creditPaid, true)
})
