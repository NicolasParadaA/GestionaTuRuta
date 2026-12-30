import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { createApp } from '../../src/app.js'
import type { ExpenseRecord } from '../../src/features/fletes/expenseRepository.js'
import { installTestAuthEnv, installTestSession } from '../support/auth.js'
import { createTestDatabase } from '../support/testDatabase.js'
import { startTestServer } from '../support/testServer.js'

installTestAuthEnv()

const GENERAL: ExpenseRecord = {
  id: 'gasto-general-1',
  tripId: 'flete-b',
  date: '2026-03-14',
  concept: 'Almuerzo',
  amount: 1200,
  category: 'other',
  needsReview: false,
}

const TRIP_A_1: ExpenseRecord = {
  id: 'gasto-a-1',
  tripId: 'flete-a',
  date: '2026-03-14',
  concept: 'Peaje',
  amount: 1500.5,
  category: 'toll',
  needsReview: false,
}

const TRIP_A_2: ExpenseRecord = {
  id: 'gasto-a-2',
  tripId: 'flete-a',
  date: '',
  concept: '',
  amount: null,
  category: 'toll',
  needsReview: true,
}

const TRIP_B_1: ExpenseRecord = {
  id: 'gasto-b-1',
  tripId: 'flete-b',
  date: '2026-03-15',
  concept: 'Estacionamiento',
  amount: 0,
  category: 'other',
  needsReview: false,
}

const INVALID_EXPENSE_BODY = { error: { message: 'Invalid expense' } }

async function setupApi(t: TestContext): Promise<string> {
  const testDatabase = await createTestDatabase('test_gastos_api')
  const server = await startTestServer(createApp(testDatabase.database))
  await installTestSession(t, server.baseUrl)

  t.after(async () => {
    await server.close()
    await testDatabase.drop()
  })

  return server.baseUrl
}

async function putJson(baseUrl: string, path: string, body: unknown): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function seedTrip(baseUrl: string, id: string): Promise<void> {
  const response = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(makeTrip(id)),
  })
  assert.equal(response.status, 201)
}

test('GET /expenses lista vacío y PUT /expenses guarda y devuelve la lista ordenada sin position', async (t) => {
  const baseUrl = await setupApi(t)
  await seedTrip(baseUrl, 'flete-a')
  await seedTrip(baseUrl, 'flete-b')

  const emptyResponse = await fetch(`${baseUrl}/expenses`)
  assert.equal(emptyResponse.status, 200)
  assert.deepStrictEqual(await emptyResponse.json(), [])

  const expenses = [TRIP_A_1, GENERAL, TRIP_B_1]
  const putResponse = await putJson(baseUrl, '/expenses', { expenses })
  assert.equal(putResponse.status, 200)
  assert.deepStrictEqual(await putResponse.json(), expenses)

  const listResponse = await fetch(`${baseUrl}/expenses`)
  assert.equal(listResponse.status, 200)
  assert.deepStrictEqual(await listResponse.json(), expenses)
})

test('PUT /expenses aplica merge por id y removed sin perder filas no tocadas', async (t) => {
  const baseUrl = await setupApi(t)
  await seedTrip(baseUrl, 'flete-a')
  await seedTrip(baseUrl, 'flete-b')
  await putJson(baseUrl, '/expenses', {
    expenses: [GENERAL, TRIP_A_1, TRIP_A_2, TRIP_B_1],
  })

  const updatedTripA1: ExpenseRecord = {
    ...TRIP_A_1,
    concept: 'Peaje corregido',
    amount: 1800,
  }
  const newGeneral: ExpenseRecord = {
    id: 'gasto-general-2',
    tripId: 'flete-b',
    date: '2026-03-16',
    concept: 'Lavado',
    amount: null,
    category: 'other',
    needsReview: true,
  }

  const putResponse = await putJson(baseUrl, '/expenses', {
    expenses: [updatedTripA1, newGeneral],
    removed: [TRIP_A_2.id],
  })
  assert.equal(putResponse.status, 200)

  const expected = [GENERAL, updatedTripA1, TRIP_B_1, newGeneral]
  assert.deepStrictEqual(await putResponse.json(), expected)

  const listResponse = await fetch(`${baseUrl}/expenses`)
  assert.equal(listResponse.status, 200)
  assert.deepStrictEqual(await listResponse.json(), expected)
})

test('PUT /trips/:tripId/expenses reemplaza solo los gastos del flete y fuerza el tripId de la ruta', async (t) => {
  const baseUrl = await setupApi(t)
  await seedTrip(baseUrl, 'flete-a')
  await seedTrip(baseUrl, 'flete-b')
  await putJson(baseUrl, '/expenses', {
    expenses: [GENERAL, TRIP_A_1, TRIP_B_1, TRIP_A_2],
  })

  const wrongTrip: ExpenseRecord = {
    ...TRIP_A_1,
    tripId: 'flete-b',
    concept: 'Peaje actualizado',
  }
  const newTripA: ExpenseRecord = {
    id: 'gasto-a-3',
    tripId: 'flete-a',
    date: '2026-03-17',
    concept: 'Lavado',
    amount: 50000,
    category: 'other',
    needsReview: false,
  }

  const putResponse = await putJson(baseUrl, '/trips/flete-a/expenses', {
    expenses: [wrongTrip, newTripA],
  })
  assert.equal(putResponse.status, 200)

  const expected = [
    GENERAL,
    TRIP_B_1,
    { ...wrongTrip, tripId: 'flete-a' },
    { ...newTripA, tripId: 'flete-a' },
  ]
  assert.deepStrictEqual(await putResponse.json(), expected)

  const listResponse = await fetch(`${baseUrl}/expenses`)
  assert.equal(listResponse.status, 200)
  assert.deepStrictEqual(await listResponse.json(), expected)
})

test('PUT /trips/:tripId/expenses acepta items sin tripId y lista vacía borra solo ese flete', async (t) => {
  const baseUrl = await setupApi(t)
  await seedTrip(baseUrl, 'flete-a')
  await seedTrip(baseUrl, 'flete-b')
  await putJson(baseUrl, '/expenses', {
    expenses: [GENERAL, TRIP_A_1, TRIP_B_1],
  })

  const { tripId: _tripId, ...withoutTripId } = TRIP_A_1
  const replacedResponse = await putJson(baseUrl, '/trips/flete-a/expenses', {
    expenses: [{ ...withoutTripId, concept: 'Sin tripId' }],
  })
  assert.equal(replacedResponse.status, 200)
  assert.deepStrictEqual(await replacedResponse.json(), [
    GENERAL,
    TRIP_B_1,
    { ...withoutTripId, tripId: 'flete-a', concept: 'Sin tripId' },
  ])

  const clearedResponse = await putJson(baseUrl, '/trips/flete-a/expenses', { expenses: [] })
  assert.equal(clearedResponse.status, 200)
  assert.deepStrictEqual(await clearedResponse.json(), [GENERAL, TRIP_B_1])
})

test('PUT /trips/:tripId/expenses rechaza con 409 un id de otro flete sin modificar datos', async (t) => {
  const baseUrl = await setupApi(t)
  await seedTrip(baseUrl, 'flete-a')
  await seedTrip(baseUrl, 'flete-b')
  await putJson(baseUrl, '/expenses', {
    expenses: [GENERAL, TRIP_A_1, TRIP_B_1],
  })

  const conflictResponse = await putJson(baseUrl, '/trips/flete-a/expenses', {
    expenses: [{ ...TRIP_B_1, tripId: 'flete-a', concept: 'Intento de mover' }],
  })
  assert.equal(conflictResponse.status, 409)
  assert.deepStrictEqual(await conflictResponse.json(), {
    error: { message: 'Expense id belongs to another trip' },
  })

  const listResponse = await fetch(`${baseUrl}/expenses`)
  assert.equal(listResponse.status, 200)
  assert.deepStrictEqual(await listResponse.json(), [GENERAL, TRIP_A_1, TRIP_B_1])
})

test('PUT /expenses rechaza bodies inválidos con 400 sin modificar datos', async (t) => {
  const baseUrl = await setupApi(t)
  await seedTrip(baseUrl, 'flete-a')
  await putJson(baseUrl, '/expenses', { expenses: [TRIP_A_1] })

  const invalidBodies: unknown[] = [
    {},
    { expenses: 'no-es-lista' },
    { expenses: [{ ...TRIP_A_1, id: '' }] },
    { expenses: [{ ...TRIP_A_1, tripId: '' }] },
    { expenses: [{ ...TRIP_A_1, tripId: null }] },
    { expenses: [{ ...TRIP_A_1, date: '2026-02-31' }] },
    { expenses: [{ ...TRIP_A_1, concept: 'a'.repeat(121) }] },
    { expenses: [{ ...TRIP_A_1, concept: null }] },
    { expenses: [{ ...TRIP_A_1, amount: -1 }] },
    { expenses: [{ ...TRIP_A_1, category: 'maintenance' }] },
    { expenses: [{ ...TRIP_A_1, needsReview: 'si' }] },
    { expenses: [TRIP_A_1], removed: 'gasto-a-1' },
    { expenses: [TRIP_A_1], removed: [123] },
  ]

  for (const invalidBody of invalidBodies) {
    const response = await putJson(baseUrl, '/expenses', invalidBody)
    assert.equal(response.status, 400)
    assert.deepStrictEqual(await response.json(), INVALID_EXPENSE_BODY)
  }

  const listResponse = await fetch(`${baseUrl}/expenses`)
  assert.equal(listResponse.status, 200)
  assert.deepStrictEqual(await listResponse.json(), [TRIP_A_1])
})

test('PUT /expenses acepta el catálogo vigente y conserva el concept legado si se omite', async (t) => {
  const baseUrl = await setupApi(t)
  await seedTrip(baseUrl, 'flete-a')
  await seedTrip(baseUrl, 'flete-b')
  await putJson(baseUrl, '/expenses', { expenses: [TRIP_A_1, GENERAL] })

  const partsWithoutConcept = {
    id: TRIP_A_1.id,
    tripId: TRIP_A_1.tripId,
    date: TRIP_A_1.date,
    amount: 2100,
    category: 'parts',
    needsReview: false,
  }
  const newFoodWithoutConcept = {
    id: 'gasto-comida',
    tripId: 'flete-b',
    date: '2026-03-16',
    amount: 4500,
    category: 'food',
    needsReview: false,
  }

  const putResponse = await putJson(baseUrl, '/expenses', {
    expenses: [partsWithoutConcept, newFoodWithoutConcept],
  })
  assert.equal(putResponse.status, 200)
  assert.deepStrictEqual(await putResponse.json(), [
    {
      ...partsWithoutConcept,
      concept: TRIP_A_1.concept,
    },
    GENERAL,
    {
      ...newFoodWithoutConcept,
      concept: '',
    },
  ])

  const tripResponse = await putJson(baseUrl, '/trips/flete-b/expenses', {
    expenses: [
      {
        ...newFoodWithoutConcept,
        category: 'food',
      },
      {
        ...newFoodWithoutConcept,
        id: 'gasto-repuesto',
        category: 'parts',
      },
    ],
  })
  assert.equal(tripResponse.status, 200)
  const tripExpenses = (await tripResponse.json()) as Array<{
    id: string
    tripId: string
    concept: string
    category: string
  }>
  assert.deepStrictEqual(
    tripExpenses
      .filter((expense) => expense.tripId === 'flete-b')
      .map((expense) => ({ id: expense.id, concept: expense.concept, category: expense.category })),
    [
      { id: newFoodWithoutConcept.id, concept: '', category: 'food' },
      { id: 'gasto-repuesto', concept: '', category: 'parts' },
    ],
  )
})

test('PUT /expenses acepta fuel legado para reenviar sin cambios una fila existente', async (t) => {
  const baseUrl = await setupApi(t)
  await seedTrip(baseUrl, 'flete-a')
  const legacyFuel = { ...TRIP_A_1, concept: 'Petroleo', category: 'fuel' }

  const firstResponse = await putJson(baseUrl, '/expenses', { expenses: [legacyFuel] })
  assert.equal(firstResponse.status, 200)
  assert.deepStrictEqual(await firstResponse.json(), [legacyFuel])

  const listResponse = await fetch(`${baseUrl}/expenses`)
  assert.equal(listResponse.status, 200)
  assert.deepStrictEqual(await listResponse.json(), [legacyFuel])

  const updatedFuel = { ...legacyFuel, amount: 600000 }
  const secondResponse = await putJson(baseUrl, '/expenses', { expenses: [updatedFuel] })
  assert.equal(secondResponse.status, 200)
  assert.deepStrictEqual(await secondResponse.json(), [updatedFuel])
})

test('PUT /expenses rechaza un tripId inexistente con 404 sin modificar datos', async (t) => {
  const baseUrl = await setupApi(t)
  await seedTrip(baseUrl, 'flete-a')
  await seedTrip(baseUrl, 'flete-b')
  await putJson(baseUrl, '/expenses', { expenses: [GENERAL, TRIP_A_1] })

  const response = await putJson(baseUrl, '/expenses', {
    expenses: [{ ...TRIP_A_2, tripId: 'flete-inexistente' }],
  })
  assert.equal(response.status, 404)
  assert.deepStrictEqual(await response.json(), {
    error: { message: 'Trip not found' },
  })

  const listResponse = await fetch(`${baseUrl}/expenses`)
  assert.equal(listResponse.status, 200)
  assert.deepStrictEqual(await listResponse.json(), [GENERAL, TRIP_A_1])
})

test('PUT /trips/:tripId/expenses responde 404 Trip not found sin escribir cuando el flete no existe', async (t) => {
  const baseUrl = await setupApi(t)
  await seedTrip(baseUrl, 'flete-a')
  await seedTrip(baseUrl, 'flete-b')
  await putJson(baseUrl, '/expenses', {
    expenses: [GENERAL, TRIP_A_1, TRIP_B_1],
  })

  for (const body of [
    { expenses: [{ ...TRIP_A_1, id: 'gasto-huerfano', concept: 'No debe guardarse' }] },
    { expenses: [] },
  ]) {
    const response = await putJson(baseUrl, '/trips/flete-inexistente/expenses', body)
    assert.equal(response.status, 404)
    assert.deepStrictEqual(await response.json(), {
      error: { message: 'Trip not found' },
    })
  }

  const listResponse = await fetch(`${baseUrl}/expenses`)
  assert.equal(listResponse.status, 200)
  assert.deepStrictEqual(await listResponse.json(), [GENERAL, TRIP_A_1, TRIP_B_1])
})

test('PUT /trips/:tripId/expenses rechaza bodies inválidos con 400 sin modificar datos', async (t) => {
  const baseUrl = await setupApi(t)
  await seedTrip(baseUrl, 'flete-a')
  await seedTrip(baseUrl, 'flete-b')
  await putJson(baseUrl, '/expenses', { expenses: [GENERAL, TRIP_A_1] })

  const invalidBodies: unknown[] = [
    {},
    { expenses: 'no-es-lista' },
    { expenses: [{ ...TRIP_A_1, id: '' }] },
    { expenses: [{ ...TRIP_A_1, date: '2026-02-31' }] },
    { expenses: [{ ...TRIP_A_1, concept: 'a'.repeat(121) }] },
    { expenses: [{ ...TRIP_A_1, amount: -0.01 }] },
    { expenses: [{ ...TRIP_A_1, category: 'peaje' }] },
    { expenses: [{ ...TRIP_A_1, needsReview: 1 }] },
  ]

  for (const invalidBody of invalidBodies) {
    const response = await putJson(baseUrl, '/trips/flete-a/expenses', invalidBody)
    assert.equal(response.status, 400)
    assert.deepStrictEqual(await response.json(), INVALID_EXPENSE_BODY)
  }

  const listResponse = await fetch(`${baseUrl}/expenses`)
  assert.equal(listResponse.status, 200)
  assert.deepStrictEqual(await listResponse.json(), [GENERAL, TRIP_A_1])
})

test('la API de gastos no rompe GET/PUT /trips/:id existentes', async (t) => {
  const baseUrl = await setupApi(t)
  const trip = {
    id: 'flete-a',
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
    finished: false,
    fuelLoads: [],
    advances: [],
    departure: '08:15',
    arrival: '13:40',
    notes: 'Descarga en playa 3',
  }

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trip),
  })
  assert.equal(createdResponse.status, 201)

  const foundResponse = await fetch(`${baseUrl}/trips/${trip.id}`)
  assert.equal(foundResponse.status, 200)
  assert.deepStrictEqual(await foundResponse.json(), trip)

  const { id: _id, fuelLoads: _fuelLoads, advances: _advances, ...core } = trip
  const updatedResponse = await putJson(baseUrl, `/trips/${trip.id}`, {
    ...core,
    notes: 'Actualizado',
  })
  assert.equal(updatedResponse.status, 200)
  assert.deepStrictEqual(await updatedResponse.json(), { ...trip, notes: 'Actualizado' })
})

function makeTrip(id: string): Record<string, unknown> {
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
    finished: false,
    fuelLoads: [],
    advances: [],
    departure: '08:15',
    arrival: '13:40',
    notes: 'Descarga en playa 3',
  }
}

const TRIP_FINISHED_BODY = { error: { message: 'Trip is finished' } }

test('PUT /trips/:tripId/expenses rechaza con 409 un flete terminado y reabrir restaura la edición', async (t) => {
  const baseUrl = await setupApi(t)

  for (const id of ['flete-a', 'flete-b']) {
    const created = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makeTrip(id)),
    })
    assert.equal(created.status, 201)
  }

  await putJson(baseUrl, '/expenses', { expenses: [GENERAL, TRIP_A_1, TRIP_B_1] })

  const finishResponse = await putJson(baseUrl, '/trips/flete-a/finished', { finished: true })
  assert.equal(finishResponse.status, 200)

  for (const body of [
    { expenses: [{ ...TRIP_A_1, concept: 'Bloqueado' }] },
    { expenses: [] },
  ]) {
    const blocked = await putJson(baseUrl, '/trips/flete-a/expenses', body)
    assert.equal(blocked.status, 409)
    assert.deepStrictEqual(await blocked.json(), TRIP_FINISHED_BODY)
  }

  const invalidWhileFinished = await putJson(baseUrl, '/trips/flete-a/expenses', {
    expenses: 'no-es-lista',
  })
  assert.equal(invalidWhileFinished.status, 400)
  assert.deepStrictEqual(await invalidWhileFinished.json(), INVALID_EXPENSE_BODY)

  const listedUnchanged = await fetch(`${baseUrl}/expenses`)
  assert.equal(listedUnchanged.status, 200)
  assert.deepStrictEqual(await listedUnchanged.json(), [GENERAL, TRIP_A_1, TRIP_B_1])

  const reopenResponse = await putJson(baseUrl, '/trips/flete-a/finished', { finished: false })
  assert.equal(reopenResponse.status, 200)

  const reopened = await putJson(baseUrl, '/trips/flete-a/expenses', {
    expenses: [{ ...TRIP_A_1, concept: 'Reabierto' }],
  })
  assert.equal(reopened.status, 200)
  assert.deepStrictEqual(await reopened.json(), [
    GENERAL,
    TRIP_B_1,
    { ...TRIP_A_1, concept: 'Reabierto' },
  ])
})

test('PUT /expenses rechaza con 409 gastos que tocan un flete terminado y reabrir habilita editarlos', async (t) => {
  const baseUrl = await setupApi(t)

  for (const id of ['flete-a', 'flete-b']) {
    const created = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(makeTrip(id)),
    })
    assert.equal(created.status, 201)
  }

  await putJson(baseUrl, '/expenses', { expenses: [GENERAL, TRIP_A_1, TRIP_B_1] })

  const finishResponse = await putJson(baseUrl, '/trips/flete-a/finished', { finished: true })
  assert.equal(finishResponse.status, 200)

  const blockedBodies = [
    {
      expenses: [
        { ...GENERAL, id: 'gasto-a-nuevo', tripId: 'flete-a', concept: 'Nuevo en terminado' },
      ],
    },
    { expenses: [{ ...TRIP_A_1, concept: 'Actualizar terminado' }] },
    { expenses: [], removed: [TRIP_A_1.id] },
    { expenses: [{ ...TRIP_A_1, tripId: 'flete-b', concept: 'Mover desde terminado' }] },
    { expenses: [{ ...TRIP_B_1, tripId: 'flete-a', concept: 'Mover hacia terminado' }] },
    { expenses: [{ ...GENERAL, tripId: 'flete-a', concept: 'Asignar a terminado' }] },
  ]

  for (const body of blockedBodies) {
    const blocked = await putJson(baseUrl, '/expenses', body)
    assert.equal(blocked.status, 409)
    assert.deepStrictEqual(await blocked.json(), TRIP_FINISHED_BODY)
  }

  const listedUnchanged = await fetch(`${baseUrl}/expenses`)
  assert.equal(listedUnchanged.status, 200)
  assert.deepStrictEqual(await listedUnchanged.json(), [GENERAL, TRIP_A_1, TRIP_B_1])

  const updatedGeneral: ExpenseRecord = { ...GENERAL, concept: 'Almuerzo editado' }
  const updatedTripB: ExpenseRecord = { ...TRIP_B_1, concept: 'Estacionamiento editado' }
  const newTripB: ExpenseRecord = {
    ...TRIP_A_2,
    id: 'gasto-b-nuevo',
    tripId: 'flete-b',
    concept: 'Nuevo en flete abierto',
  }
  const allowed = await putJson(baseUrl, '/expenses', {
    expenses: [updatedGeneral, updatedTripB, newTripB],
  })
  assert.equal(allowed.status, 200)
  const expectedAllowed = [updatedGeneral, TRIP_A_1, updatedTripB, newTripB]
  assert.deepStrictEqual(await allowed.json(), expectedAllowed)

  const reopenResponse = await putJson(baseUrl, '/trips/flete-a/finished', { finished: false })
  assert.equal(reopenResponse.status, 200)

  const reopened = await putJson(baseUrl, '/expenses', {
    expenses: [{ ...TRIP_A_1, concept: 'Reabierto' }],
    removed: [newTripB.id],
  })
  assert.equal(reopened.status, 200)
  assert.deepStrictEqual(await reopened.json(), [
    updatedGeneral,
    { ...TRIP_A_1, concept: 'Reabierto' },
    updatedTripB,
  ])
})


test('PUT /expenses acepta fares, recorta concept y exige descripción 1-120 para other en ambas rutas', async (t) => {
  const baseUrl = await setupApi(t)
  await seedTrip(baseUrl, 'flete-a')
  await seedTrip(baseUrl, 'flete-b')

  const other = {
    ...GENERAL,
    id: 'gasto-otro',
    concept: '  Almuerzo  ',
    category: 'other',
  }
  const fares = {
    ...TRIP_A_1,
    id: 'gasto-pasajes',
    concept: '  Pasajes  ',
    category: 'fares',
  }
  const putResponse = await putJson(baseUrl, '/expenses', { expenses: [other, fares] })
  assert.equal(putResponse.status, 200)
  assert.deepStrictEqual(await putResponse.json(), [
    { ...other, concept: 'Almuerzo' },
    { ...fares, concept: 'Pasajes' },
  ])

  const invalidOtherBodies = [
    { ...GENERAL, category: 'other', concept: '' },
    { ...GENERAL, category: 'other', concept: '   ' },
    { ...GENERAL, category: 'other', concept: 'a'.repeat(121) },
    (() => {
      const { concept: _concept, ...withoutConcept } = GENERAL
      return { ...withoutConcept, category: 'other' }
    })(),
  ]
  for (const invalid of invalidOtherBodies) {
    const invalidAll = await putJson(baseUrl, '/expenses', { expenses: [invalid] })
    assert.equal(invalidAll.status, 400)
    assert.deepStrictEqual(await invalidAll.json(), INVALID_EXPENSE_BODY)

    const invalidTrip = await putJson(baseUrl, '/trips/flete-a/expenses', {
      expenses: [invalid],
    })
    assert.equal(invalidTrip.status, 400)
    assert.deepStrictEqual(await invalidTrip.json(), INVALID_EXPENSE_BODY)
  }

  const afterInvalid = await fetch(`${baseUrl}/expenses`)
  assert.deepStrictEqual(await afterInvalid.json(), [
    { ...other, concept: 'Almuerzo' },
    { ...fares, concept: 'Pasajes' },
  ])

  const tripResponse = await putJson(baseUrl, '/trips/flete-a/expenses', {
    expenses: [
      { ...TRIP_A_1, id: 'gasto-pasaje-trip', category: 'fares', concept: '  Pasajes  ' },
    ],
  })
  assert.equal(tripResponse.status, 200)
  const tripExpenses = (await tripResponse.json()) as ExpenseRecord[]
  assert.deepStrictEqual(
    tripExpenses.find((expense) => expense.id === 'gasto-pasaje-trip'),
    { ...TRIP_A_1, id: 'gasto-pasaje-trip', category: 'fares', concept: 'Pasajes' },
  )
})

test('GET /expenses expone sin error filas históricas other con concept vacío', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos_historico')
  const server = await startTestServer(createApp(testDatabase.database))
  await installTestSession(t, server.baseUrl)
  t.after(async () => {
    await server.close()
    await testDatabase.drop()
  })

  await seedTrip(server.baseUrl, 'flete-a')
  const tripResponse = await fetch(`${server.baseUrl}/trips/flete-a`)
  assert.equal(tripResponse.status, 200)

  const { db } = { db: testDatabase.database }
  const { sql } = await import('drizzle-orm')
  await db.execute(sql`
    INSERT INTO expenses (id, trip_id, position, date, concept, amount, category, needs_review, user_id)
    VALUES ('gasto-otro-historico', 'flete-a', 0, '2026-03-14', '', 500, 'other', false, ${(await import('../support/auth.js')).TEST_AUTH_USER_ID})
  `)

  const response = await fetch(`${server.baseUrl}/expenses`)
  assert.equal(response.status, 200)
  assert.deepStrictEqual(await response.json(), [
    {
      id: 'gasto-otro-historico',
      tripId: 'flete-a',
      date: '2026-03-14',
      concept: '',
      amount: 500,
      category: 'other',
      needsReview: false,
    },
  ])
})
