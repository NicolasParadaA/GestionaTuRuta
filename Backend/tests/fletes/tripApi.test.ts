import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { sql } from 'drizzle-orm'
import { createApp } from '../../src/app.js'
import {
  ExpenseTripConflictError,
  TripAlreadyExistsError,
  TripFinishedError,
  TripNotFoundError,
} from '../../src/features/fletes/domainErrors.js'
import type { TripRecord } from '../../src/features/fletes/tripMappers.js'
import { installTestAuthEnv, installTestSession } from '../support/auth.js'
import { createTestDatabase, createTestDatabaseProxy } from '../support/testDatabase.js'
import { startTestServer } from '../support/testServer.js'

installTestAuthEnv()

const FIXTURE: TripRecord = {
  id: 'flete-api-1',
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

const EMPTY_TRIP: TripRecord = {
  id: 'flete-vacio-1',
  updatedAt: '2026-03-14T10:00:00.000Z',
  date: '',
  deliveryDate: null,
  freightValue: null,
  guide: '',
  origin: '',
  destination: '',
  product: '',
  weight: null,
  startOdometer: null,
  endOdometer: null,
  finished: false,
  fuelLoads: [],
  advances: [],
  departure: '',
  arrival: '',
  notes: '',
}

const SECOND_FIXTURE: TripRecord = {
  ...EMPTY_TRIP,
  id: 'flete-vacio-2',
  updatedAt: '2026-03-15T09:30:00.000Z',
  date: '2026-03-15',
}

type FuelLoadFixture = TripRecord['fuelLoads'][number]

function makeFuelLoad(overrides: Partial<FuelLoadFixture> = {}): FuelLoadFixture {
  return {
    id: 'carga-1',
    odometer: 100,
    liters: 10,
    amount: 1000,
    paymentMethod: 'shell',
    fuelDate: '2026-03-14',
    fuelGuide: 'G-001',
    creditPaid: false,
    creditPaidAt: null,
    ...overrides,
  }
}

async function setupApiWithDatabase(t: TestContext) {
  const testDatabase = await createTestDatabase('test_fletes_api')
  const server = await startTestServer(createApp(testDatabase.database))
  await installTestSession(t, server.baseUrl)

  t.after(async () => {
    await server.close()
    await testDatabase.drop()
  })

  return { baseUrl: server.baseUrl, database: testDatabase.database }
}

async function setupApi(t: TestContext): Promise<string> {
  return (await setupApiWithDatabase(t)).baseUrl
}

test('la API HTTP crea y lista fletes y rechaza un flete inválido sin guardarlo', async (t) => {
  const baseUrl = await setupApi(t)

  const emptyResponse = await fetch(`${baseUrl}/trips`)
  assert.equal(emptyResponse.status, 200)
  assert.deepStrictEqual(await emptyResponse.json(), [])

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(FIXTURE),
  })
  assert.equal(createdResponse.status, 201)
  assert.deepStrictEqual(await createdResponse.json(), FIXTURE)

  const listedResponse = await fetch(`${baseUrl}/trips`)
  assert.equal(listedResponse.status, 200)
  assert.deepStrictEqual(await listedResponse.json(), [FIXTURE])

  const invalidResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...FIXTURE, id: '', weight: 'no-numerico' }),
  })
  assert.equal(invalidResponse.status, 400)
  assert.deepStrictEqual(await invalidResponse.json(), {
    error: { message: 'Invalid trip' },
  })

  const listedAfterInvalidResponse = await fetch(`${baseUrl}/trips`)
  assert.equal(listedAfterInvalidResponse.status, 200)
  assert.deepStrictEqual(await listedAfterInvalidResponse.json(), [FIXTURE])
})

test('la API acepta un payload vacío y descarta las claves desconocidas', async (t) => {
  const baseUrl = await setupApi(t)

  const response = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...EMPTY_TRIP,
      finished: true,
      expenses: [{ id: 'gasto-1' }],
      unknownTopLevel: 'ignorar',
    }),
  })

  assert.equal(response.status, 201)
  assert.deepStrictEqual(await response.json(), EMPTY_TRIP)
})

test('la API responde 400 con envelope JSON ante un body JSON malformado', async (t) => {
  const baseUrl = await setupApi(t)

  const response = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"id": ',
  })

  assert.equal(response.status, 400)
  assert.deepStrictEqual(await response.json(), {
    error: { message: 'Invalid JSON' },
  })
})

test('la API rechaza como viaje inválido un body sin Content-Type JSON', async (t) => {
  const baseUrl = await setupApi(t)

  // express.json() solo parsea application/json: sin ese Content-Type (ausente
  // o incorrecto) `req.body` llega vacío y tripInputSchema responde Invalid trip.
  const withoutJsonContentType = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    body: JSON.stringify(FIXTURE),
  })
  assert.equal(withoutJsonContentType.status, 400)
  assert.deepStrictEqual(await withoutJsonContentType.json(), {
    error: { message: 'Invalid trip' },
  })

  const wrongContentType = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify(FIXTURE),
  })
  assert.equal(wrongContentType.status, 400)
  assert.deepStrictEqual(await wrongContentType.json(), {
    error: { message: 'Invalid trip' },
  })

  const listedResponse = await fetch(`${baseUrl}/trips`)
  assert.equal(listedResponse.status, 200)
  assert.deepStrictEqual(await listedResponse.json(), [])
})

test('la API POST /trips es idempotente con el mismo id y contenido, y rechaza contenido distinto con 409 sin escribir', async (t) => {
  const baseUrl = await setupApi(t)
  const fuelLoads = [
    makeFuelLoad({
      id: 'carga-1',
      odometer: 104300,
      liters: 35,
      amount: 48000,
      paymentMethod: 'cash',
      fuelGuide: 'G-001',
    }),
    makeFuelLoad({
      id: 'carga-2',
      odometer: null,
      liters: 10,
      amount: null,
      paymentMethod: 'shell',
      fuelGuide: 'G-002',
    }),
  ]
  const advances = [
    { id: 'abono-1', date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: 45000 },
  ]
  const trip: TripRecord = { ...FIXTURE, id: 'flete-idempotente', fuelLoads, advances }

  const firstResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trip),
  })
  assert.equal(firstResponse.status, 201)
  assert.deepStrictEqual(await firstResponse.json(), trip)

  const retryResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trip),
  })
  assert.equal(retryResponse.status, 200)
  assert.deepStrictEqual(await retryResponse.json(), trip)

  const { fuelLoads: _loads, advances: _advances, ...core } = trip
  const differentBodies = [
    core,
    { ...trip, notes: 'Contenido distinto' },
    { ...trip, fuelLoads: [...fuelLoads].reverse() },
    {
      ...trip,
      fuelLoads: [
        { ...fuelLoads[0], fuelDate: '2026-03-13' },
        fuelLoads[1],
      ],
    },
    {
      ...trip,
      fuelLoads: [
        { ...fuelLoads[0], fuelGuide: 'G-003' },
        fuelLoads[1],
      ],
    },
    {
      ...trip,
      fuelLoads: [
        { ...fuelLoads[0], creditPaid: true, creditPaidAt: '2026-03-15T10:00:00.000Z' },
        fuelLoads[1],
      ],
    },
    {
      ...trip,
      advances: [{ ...advances[0], amount: 46000 }],
    },
    {
      ...trip,
      advances: [{ ...advances[0], category: 'food' }],
    },
  ]
  for (const body of differentBodies) {
    const conflictResponse = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    assert.equal(conflictResponse.status, 409)
    assert.deepStrictEqual(await conflictResponse.json(), {
      error: { message: 'Trip already exists' },
    })
  }

  const listedResponse = await fetch(`${baseUrl}/trips`)
  assert.equal(listedResponse.status, 200)
  assert.deepStrictEqual(await listedResponse.json(), [trip])

  const foundResponse = await fetch(`${baseUrl}/trips/${trip.id}`)
  assert.equal(foundResponse.status, 200)
  assert.deepStrictEqual(await foundResponse.json(), trip)

  const finishResponse = await fetch(`${baseUrl}/trips/${trip.id}/finished`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ finished: true }),
  })
  assert.equal(finishResponse.status, 200)

  const finishedRetry = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trip),
  })
  assert.equal(finishedRetry.status, 200)
  assert.deepStrictEqual(await finishedRetry.json(), { ...trip, finished: true })

  const listedAfterRetry = await fetch(`${baseUrl}/trips`)
  assert.equal(listedAfterRetry.status, 200)
  assert.deepStrictEqual(await listedAfterRetry.json(), [{ ...trip, finished: true }])
})

test('la API persiste deliveryDate, acepta borrador null y rechaza fechas inválidas sin guardar', async (t) => {
  const baseUrl = await setupApi(t)

  const withDate: TripRecord = { ...FIXTURE, id: 'flete-entrega', deliveryDate: '2026-04-02' }
  const created = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(withDate),
  })
  assert.equal(created.status, 201)
  assert.deepStrictEqual(await created.json(), withDate)

  const draftWithoutDate: TripRecord = { ...EMPTY_TRIP, id: 'flete-borrador-sin-entrega' }
  const draftResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draftWithoutDate),
  })
  assert.equal(draftResponse.status, 201)
  assert.deepStrictEqual(await draftResponse.json(), draftWithoutDate)

  for (const deliveryDate of [
    '2026-02-31',
    '2026-13-01',
    '14-03-2026',
    '2026-3-14',
    '2026-03-14T10:00:00.000Z',
    123,
  ]) {
    const invalidPost = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...withDate, id: 'flete-fecha-invalida', deliveryDate }),
    })
    assert.equal(invalidPost.status, 400)
    assert.deepStrictEqual(await invalidPost.json(), { error: { message: 'Invalid trip' } })

    const invalidPut = await fetch(`${baseUrl}/trips/${withDate.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...withDate, deliveryDate }),
    })
    assert.equal(invalidPut.status, 400)
    assert.deepStrictEqual(await invalidPut.json(), { error: { message: 'Invalid trip' } })
  }

  const { id: _id, ...withoutId } = withDate
  const updated = await fetch(`${baseUrl}/trips/${withDate.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...withoutId, deliveryDate: '2026-04-03' }),
  })
  assert.equal(updated.status, 200)
  assert.deepStrictEqual(await updated.json(), { ...withDate, deliveryDate: '2026-04-03' })

  const listed = await fetch(`${baseUrl}/trips`)
  assert.equal(listed.status, 200)
  const listedTrips = (await listed.json()) as TripRecord[]
  assert.equal(listedTrips.find((trip) => trip.id === 'flete-fecha-invalida'), undefined)
  assert.equal(
    listedTrips.find((trip) => trip.id === withDate.id)?.deliveryDate,
    '2026-04-03',
  )
})

test('la API rechaza terminar un flete sin deliveryDate y lo permite cuando ya tiene una', async (t) => {
  const baseUrl = await setupApi(t)
  const incomplete: TripRecord = { ...FIXTURE, id: 'flete-sin-entrega-api', deliveryDate: null }
  const created = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(incomplete),
  })
  assert.equal(created.status, 201)

  for (const deliveryDate of [null, '']) {
    const saved = await fetch(`${baseUrl}/trips/${incomplete.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...incomplete, deliveryDate }),
    })
    assert.equal(saved.status, 200)

    const rejected = await fetch(`${baseUrl}/trips/${incomplete.id}/finished`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ finished: true }),
    })
    assert.equal(rejected.status, 400)
    assert.deepStrictEqual(await rejected.json(), {
      error: { message: 'Trip delivery date is required' },
    })
  }

  const stillOpen = await fetch(`${baseUrl}/trips/${incomplete.id}`)
  assert.equal(stillOpen.status, 200)
  assert.equal(((await stillOpen.json()) as TripRecord).finished, false)

  const withDate = await fetch(`${baseUrl}/trips/${incomplete.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...incomplete, deliveryDate: '2026-03-20' }),
  })
  assert.equal(withDate.status, 200)

  const finished = await fetch(`${baseUrl}/trips/${incomplete.id}/finished`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ finished: true }),
  })
  assert.equal(finished.status, 200)
  const finishedBody = (await finished.json()) as TripRecord
  assert.equal(finishedBody.finished, true)
  assert.equal(finishedBody.deliveryDate, '2026-03-20')
})

test('la API persiste freightValue, acepta borrador null o cero y rechaza terminar sin valor positivo', async (t) => {
  const baseUrl = await setupApi(t)

  const withValue: TripRecord = { ...FIXTURE, id: 'flete-valor', freightValue: 1000000 }
  const created = await fetch(baseUrl + '/trips', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(withValue),
  })
  assert.equal(created.status, 201)
  assert.deepStrictEqual(await created.json(), withValue)

  const draftWithoutValue: TripRecord = { ...EMPTY_TRIP, id: 'flete-borrador-sin-valor' }
  const draftResponse = await fetch(baseUrl + '/trips', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draftWithoutValue),
  })
  assert.equal(draftResponse.status, 201)
  assert.deepStrictEqual(await draftResponse.json(), draftWithoutValue)

  const zeroDraft: TripRecord = { ...FIXTURE, id: 'flete-borrador-cero', freightValue: 0 }
  const zeroResponse = await fetch(baseUrl + '/trips', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(zeroDraft),
  })
  assert.equal(zeroResponse.status, 201)
  assert.deepStrictEqual(await zeroResponse.json(), zeroDraft)

  for (const freightValue of [-1, -0.01, '1000000', true]) {
    const invalid = await fetch(baseUrl + '/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...withValue, id: 'flete-valor-invalido', freightValue }),
    })
    assert.equal(invalid.status, 400)
    assert.deepStrictEqual(await invalid.json(), { error: { message: 'Invalid trip' } })
  }

  const noFreight: TripRecord = { ...FIXTURE, id: 'flete-sin-valor-api', freightValue: null }
  const createdNoFreight = await fetch(baseUrl + '/trips', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(noFreight),
  })
  assert.equal(createdNoFreight.status, 201)

  for (const freightValue of [null, 0]) {
    const saved = await fetch(baseUrl + '/trips/' + noFreight.id, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...noFreight, freightValue }),
    })
    assert.equal(saved.status, 200)

    const rejected = await fetch(baseUrl + '/trips/' + noFreight.id + '/finished', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ finished: true }),
    })
    assert.equal(rejected.status, 400)
    assert.deepStrictEqual(await rejected.json(), {
      error: { message: 'Trip freight value is required' },
    })
  }

  const withFreight = await fetch(baseUrl + '/trips/' + noFreight.id, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...noFreight, freightValue: 1000000 }),
  })
  assert.equal(withFreight.status, 200)

  const finished = await fetch(baseUrl + '/trips/' + noFreight.id + '/finished', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ finished: true }),
  })
  assert.equal(finished.status, 200)
  const finishedBody = (await finished.json()) as TripRecord
  assert.equal(finishedBody.finished, true)
  assert.equal(finishedBody.freightValue, 1000000)
})

test('la API expone health y responde 404 JSON en rutas desconocidas', async (t) => {
  const baseUrl = await setupApi(t)

  const healthResponse = await fetch(`${baseUrl}/health`)
  assert.equal(healthResponse.status, 200)
  assert.deepStrictEqual(await healthResponse.json(), { status: 'ok' })

  const notFoundResponse = await fetch(`${baseUrl}/ruta-desconocida`)
  assert.equal(notFoundResponse.status, 404)
  assert.deepStrictEqual(await notFoundResponse.json(), {
    error: { message: 'Not Found' },
  })
})

test('la API lista fletes en orden determinista updated_at DESC, id ASC con desempate estable', async (t) => {
  const baseUrl = await setupApi(t)
  const tieFixture: TripRecord = { ...FIXTURE, id: 'flete-api-0' }
  const fixtures = [FIXTURE, tieFixture, SECOND_FIXTURE]

  for (const fixture of fixtures) {
    const response = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fixture),
    })
    assert.equal(response.status, 201)
  }

  const expected = [SECOND_FIXTURE, tieFixture, FIXTURE]
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const listedResponse = await fetch(`${baseUrl}/trips`)
    assert.equal(listedResponse.status, 200)
    assert.deepStrictEqual(await listedResponse.json(), expected)
  }
})

test('la API devuelve un flete por id y responde 404 si no existe', async (t) => {
  const baseUrl = await setupApi(t)

  const missingBeforeCreate = await fetch(`${baseUrl}/trips/${FIXTURE.id}`)
  assert.equal(missingBeforeCreate.status, 404)
  assert.deepStrictEqual(await missingBeforeCreate.json(), {
    error: { message: 'Trip not found' },
  })

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(FIXTURE),
  })
  assert.equal(createdResponse.status, 201)

  const foundResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}`)
  assert.equal(foundResponse.status, 200)
  assert.deepStrictEqual(await foundResponse.json(), FIXTURE)

  const missingResponse = await fetch(`${baseUrl}/trips/flete-inexistente`)
  assert.equal(missingResponse.status, 404)
  assert.deepStrictEqual(await missingResponse.json(), {
    error: { message: 'Trip not found' },
  })
})

test('la API actualiza un flete existente y rechaza inválidos o inexistentes sin guardar', async (t) => {
  const baseUrl = await setupApi(t)

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(FIXTURE),
  })
  assert.equal(createdResponse.status, 201)

  const updatedFields = {
    updatedAt: '2026-03-15T12:00:00.000Z',
    date: '2026-03-15',
    deliveryDate: '2026-03-16',
    guide: 'GR-9999',
    origin: 'Cordoba',
    destination: 'Mendoza',
    product: 'Maiz',
    weight: 980,
    startOdometer: 104518.75,
    endOdometer: 104900.5,
    departure: '09:00',
    arrival: '15:30',
    notes: 'Actualizado',
  }
  const expectedUpdated: TripRecord = {
    ...updatedFields,
    id: FIXTURE.id,
    finished: false,
    freightValue: null,
    fuelLoads: [],
    advances: [],
  }

  const updatedResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...updatedFields, id: 'otro-id' }),
  })
  assert.equal(updatedResponse.status, 200)
  assert.deepStrictEqual(await updatedResponse.json(), expectedUpdated)

  const fetchedResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}`)
  assert.equal(fetchedResponse.status, 200)
  assert.deepStrictEqual(await fetchedResponse.json(), expectedUpdated)

  const otherIdResponse = await fetch(`${baseUrl}/trips/otro-id`)
  assert.equal(otherIdResponse.status, 404)

  const invalidResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...updatedFields, date: '2026-02-31' }),
  })
  assert.equal(invalidResponse.status, 400)
  assert.deepStrictEqual(await invalidResponse.json(), {
    error: { message: 'Invalid trip' },
  })

  const afterInvalidResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}`)
  assert.equal(afterInvalidResponse.status, 200)
  assert.deepStrictEqual(await afterInvalidResponse.json(), expectedUpdated)

  const missingResponse = await fetch(`${baseUrl}/trips/flete-inexistente`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updatedFields),
  })
  assert.equal(missingResponse.status, 404)
  assert.deepStrictEqual(await missingResponse.json(), {
    error: { message: 'Trip not found' },
  })

  const missingAfterUpdate = await fetch(`${baseUrl}/trips/flete-inexistente`)
  assert.equal(missingAfterUpdate.status, 404)

  const listedResponse = await fetch(`${baseUrl}/trips`)
  assert.equal(listedResponse.status, 200)
  assert.deepStrictEqual(await listedResponse.json(), [expectedUpdated])
})

test('la API crea, lista y obtiene un flete con cargas de combustible en orden', async (t) => {
  const baseUrl = await setupApi(t)
  const fuelLoads = [
    makeFuelLoad({
      id: 'carga-3',
      odometer: 104300.5,
      liters: 35.5,
      amount: 48000,
      paymentMethod: 'shell',
      fuelGuide: 'G-003',
    }),
    makeFuelLoad({
      id: 'carga-1',
      odometer: null,
      liters: 10,
      amount: null,
      paymentMethod: 'cash',
      fuelGuide: 'G-001',
    }),
    makeFuelLoad({
      id: 'carga-2',
      odometer: 104400,
      liters: null,
      amount: null,
      paymentMethod: 'copec',
      fuelGuide: 'G-002',
    }),
  ]
  const trip: TripRecord = { ...FIXTURE, id: 'flete-con-cargas', fuelLoads }

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trip),
  })
  assert.equal(createdResponse.status, 201)
  assert.deepStrictEqual(await createdResponse.json(), trip)

  const foundResponse = await fetch(`${baseUrl}/trips/${trip.id}`)
  assert.equal(foundResponse.status, 200)
  assert.deepStrictEqual(await foundResponse.json(), trip)

  const listedResponse = await fetch(`${baseUrl}/trips`)
  assert.equal(listedResponse.status, 200)
  assert.deepStrictEqual(await listedResponse.json(), [trip])

  const withoutLoadsResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...FIXTURE, id: 'flete-sin-cargas', fuelLoads: undefined }),
  })
  assert.equal(withoutLoadsResponse.status, 201)
  const withoutLoads = (await withoutLoadsResponse.json()) as TripRecord
  assert.deepStrictEqual(withoutLoads.fuelLoads, [])
})

test('la API reemplaza cargas al actualizar, preserva las existentes sin fuelLoads y las vacía con []', async (t) => {
  const baseUrl = await setupApi(t)
  const initialLoads = [
    makeFuelLoad({
      id: 'carga-a',
      odometer: 104300,
      liters: 35,
      amount: 48000,
      paymentMethod: 'shell',
      fuelGuide: 'G-A',
    }),
    makeFuelLoad({
      id: 'carga-b',
      odometer: null,
      liters: 10,
      amount: null,
      paymentMethod: 'cash',
      fuelGuide: 'G-B',
    }),
  ]

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...FIXTURE, fuelLoads: initialLoads }),
  })
  assert.equal(createdResponse.status, 201)

  const { id: _id, fuelLoads: _fuelLoads, advances: _advances, ...core } = FIXTURE
  const replacement = [
    makeFuelLoad({
      id: 'carga-c',
      odometer: 104500,
      liters: 20,
      amount: 30000,
      paymentMethod: 'copec',
      fuelGuide: 'G-C',
    }),
    makeFuelLoad({
      id: 'carga-a',
      odometer: 104600,
      liters: null,
      amount: null,
      paymentMethod: 'cash',
      fuelGuide: 'G-A',
    }),
  ]

  const replacedResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...core, fuelLoads: replacement }),
  })
  assert.equal(replacedResponse.status, 200)
  assert.deepStrictEqual(await replacedResponse.json(), {
    ...FIXTURE,
    fuelLoads: replacement,
  })

  const preservedResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...core, notes: 'Actualizado sin cargas' }),
  })
  assert.equal(preservedResponse.status, 200)
  assert.deepStrictEqual(await preservedResponse.json(), {
    ...FIXTURE,
    notes: 'Actualizado sin cargas',
    fuelLoads: replacement,
  })

  const foundResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}`)
  assert.equal(foundResponse.status, 200)
  assert.deepStrictEqual(await foundResponse.json(), {
    ...FIXTURE,
    notes: 'Actualizado sin cargas',
    fuelLoads: replacement,
  })

  const clearedResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...core, fuelLoads: [] }),
  })
  assert.equal(clearedResponse.status, 200)
  assert.deepStrictEqual(await clearedResponse.json(), { ...FIXTURE, fuelLoads: [] })
})

test('la API rechaza cargas inválidas y fletes inexistentes sin modificar datos', async (t) => {
  const baseUrl = await setupApi(t)
  const validLoads = [
    makeFuelLoad({
      id: 'carga-1',
      odometer: 104300,
      liters: 35,
      amount: 48000,
      paymentMethod: 'cash',
      fuelGuide: 'G-VALID',
    }),
  ]
  const trip: TripRecord = { ...FIXTURE, id: 'flete-cargas-validas', fuelLoads: validLoads }

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trip),
  })
  assert.equal(createdResponse.status, 201)

  for (const invalidLoad of [
    { id: '', odometer: 100, liters: 10, amount: 1000, paymentMethod: null },
    { id: 'carga-2', odometer: -1, liters: 10, amount: 1000, paymentMethod: null },
    { id: 'carga-2', odometer: 100, liters: '10', amount: 1000, paymentMethod: null },
  ]) {
    const invalidPostResponse = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...FIXTURE, id: 'flete-invalido', fuelLoads: [invalidLoad] }),
    })
    assert.equal(invalidPostResponse.status, 400)
    assert.deepStrictEqual(await invalidPostResponse.json(), {
      error: { message: 'Invalid trip' },
    })

    const invalidPutResponse = await fetch(`${baseUrl}/trips/${trip.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...FIXTURE, fuelLoads: [invalidLoad] }),
    })
    assert.equal(invalidPutResponse.status, 400)
    assert.deepStrictEqual(await invalidPutResponse.json(), {
      error: { message: 'Invalid trip' },
    })
  }

  const listedResponse = await fetch(`${baseUrl}/trips`)
  assert.equal(listedResponse.status, 200)
  assert.deepStrictEqual(await listedResponse.json(), [trip])

  const missingResponse = await fetch(`${baseUrl}/trips/flete-inexistente`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...FIXTURE, id: 'flete-inexistente', fuelLoads: validLoads }),
  })
  assert.equal(missingResponse.status, 404)
  assert.deepStrictEqual(await missingResponse.json(), {
    error: { message: 'Trip not found' },
  })

  const listedAfterMissing = await fetch(`${baseUrl}/trips`)
  assert.equal(listedAfterMissing.status, 200)
  assert.deepStrictEqual(await listedAfterMissing.json(), [trip])
})

test('la API crea, lista y obtiene un flete con abonos en orden', async (t) => {
  const baseUrl = await setupApi(t)
  const advances = [
    { id: 'abono-3', date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: 45000 },
    { id: 'abono-1', date: '', category: null, concept: '', amount: null },
    { id: 'abono-2', date: '', category: 'other', concept: 'Petróleo', amount: 120000.5 },
  ]
  const trip: TripRecord = { ...FIXTURE, id: 'flete-con-abonos', advances }

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trip),
  })
  assert.equal(createdResponse.status, 201)
  assert.deepStrictEqual(await createdResponse.json(), trip)

  const foundResponse = await fetch(`${baseUrl}/trips/${trip.id}`)
  assert.equal(foundResponse.status, 200)
  assert.deepStrictEqual(await foundResponse.json(), trip)

  const listedResponse = await fetch(`${baseUrl}/trips`)
  assert.equal(listedResponse.status, 200)
  assert.deepStrictEqual(await listedResponse.json(), [trip])

  const withoutAdvancesResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...FIXTURE, id: 'flete-sin-abonos', advances: undefined }),
  })
  assert.equal(withoutAdvancesResponse.status, 201)
  const withoutAdvances = (await withoutAdvancesResponse.json()) as TripRecord
  assert.deepStrictEqual(withoutAdvances.advances, [])
})

test('la API guarda categorías y descripción de abonos en alta, actualización, terminado y reapertura', async (t) => {
  const baseUrl = await setupApi(t)
  const advances = [
    { id: 'abono-toll', date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: 1000 },
    { id: 'abono-parts', date: '2026-03-14', category: 'parts', concept: '', amount: 2000 },
    { id: 'abono-food', date: '2026-03-14', category: 'food', concept: 'Almuerzo', amount: 3000 },
    { id: 'abono-fares', date: '2026-03-14', category: 'fares', concept: 'Pasaje', amount: 4000 },
    { id: 'abono-fuel', date: '2026-03-14', category: 'fuel', concept: 'Petróleo', amount: 4500 },
    { id: 'abono-other', date: '2026-03-14', category: 'other', concept: '  Estacionamiento  ', amount: 5000 },
  ]
  const expectedAdvances = advances.map((advance) =>
    advance.id === 'abono-other' ? { ...advance, concept: 'Estacionamiento' } : advance,
  )
  const trip: TripRecord = { ...FIXTURE, id: 'flete-categorias-abonos', advances: expectedAdvances }

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...trip, advances }),
  })
  assert.equal(createdResponse.status, 201)
  assert.deepStrictEqual(await createdResponse.json(), trip)

  const { id: _id, fuelLoads: _loads, advances: _advances, ...core } = FIXTURE
  const replacement = [
    { id: 'abono-other', date: '2026-03-15', category: 'other', concept: '  Lavado  ', amount: 7000 },
    { id: 'abono-empty', date: '', category: null, concept: '', amount: null },
  ]
  const expectedReplacement = [
    { id: 'abono-other', date: '2026-03-15', category: 'other', concept: 'Lavado', amount: 7000 },
    { id: 'abono-empty', date: '', category: null, concept: '', amount: null },
  ]
  const updatedResponse = await fetch(`${baseUrl}/trips/${trip.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...core, advances: replacement }),
  })
  assert.equal(updatedResponse.status, 200)
  assert.deepStrictEqual(await updatedResponse.json(), { ...trip, advances: expectedReplacement })

  const finishedResponse = await fetch(`${baseUrl}/trips/${trip.id}/finished`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ finished: true }),
  })
  assert.equal(finishedResponse.status, 200)
  assert.deepStrictEqual(await finishedResponse.json(), {
    ...trip,
    finished: true,
    advances: expectedReplacement,
  })

  const reopenedResponse = await fetch(`${baseUrl}/trips/${trip.id}/finished`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ finished: false }),
  })
  assert.equal(reopenedResponse.status, 200)
  assert.deepStrictEqual(await reopenedResponse.json(), { ...trip, advances: expectedReplacement })
})

test('la API lee category null de abonos históricos sin convertirlo en other', async (t) => {
  const { baseUrl, database } = await setupApiWithDatabase(t)
  const trip: TripRecord = {
    ...FIXTURE,
    id: 'flete-abono-historico',
    advances: [{ id: 'abono-plantilla', date: '', category: null, concept: '', amount: null }],
  }

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...trip, advances: [{ id: 'abono-plantilla', date: '', concept: '', amount: null }] }),
  })
  assert.equal(createdResponse.status, 201)
  assert.deepStrictEqual(await createdResponse.json(), trip)

  await database.execute(sql`
    INSERT INTO "advances" ("trip_id", "id", "position", "date", "concept", "amount")
    VALUES (${trip.id}, 'abono-historico', 1, '2026-03-01', 'Peaje historico', 2500)
  `)
  const expectedHistorical = {
    id: 'abono-historico',
    date: '2026-03-01',
    category: null,
    concept: 'Peaje historico',
    amount: 2500,
  }

  const fetchedResponse = await fetch(`${baseUrl}/trips/${trip.id}`)
  assert.equal(fetchedResponse.status, 200)
  assert.deepStrictEqual(await fetchedResponse.json(), {
    ...trip,
    advances: [...trip.advances, expectedHistorical],
  })

  const listedResponse = await fetch(`${baseUrl}/trips`)
  assert.equal(listedResponse.status, 200)
  assert.deepStrictEqual(await listedResponse.json(), [
    { ...trip, advances: [...trip.advances, expectedHistorical] },
  ])
})

test('la API reemplaza abonos al actualizar, preserva los existentes sin advances y los vacía con []', async (t) => {
  const baseUrl = await setupApi(t)
  const initialAdvances = [
    { id: 'abono-a', date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: 45000 },
    { id: 'abono-b', date: '', category: 'other', concept: 'Petróleo', amount: null },
  ]

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...FIXTURE, advances: initialAdvances }),
  })
  assert.equal(createdResponse.status, 201)

  const { id: _id, fuelLoads: _fuelLoads, advances: _advances, ...core } = FIXTURE
  const replacement = [
    { id: 'abono-b', date: '2026-03-15', category: 'other', concept: 'Petróleo corregido', amount: 130000 },
    { id: 'abono-c', date: '', category: 'other', concept: 'Estacionamiento', amount: null },
  ]

  const replacedResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...core, advances: replacement }),
  })
  assert.equal(replacedResponse.status, 200)
  assert.deepStrictEqual(await replacedResponse.json(), {
    ...FIXTURE,
    advances: replacement,
  })

  const preservedResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...core, notes: 'Actualizado sin abonos' }),
  })
  assert.equal(preservedResponse.status, 200)
  assert.deepStrictEqual(await preservedResponse.json(), {
    ...FIXTURE,
    notes: 'Actualizado sin abonos',
    advances: replacement,
  })

  const foundResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}`)
  assert.equal(foundResponse.status, 200)
  assert.deepStrictEqual(await foundResponse.json(), {
    ...FIXTURE,
    notes: 'Actualizado sin abonos',
    advances: replacement,
  })

  const clearedResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...core, advances: [] }),
  })
  assert.equal(clearedResponse.status, 200)
  assert.deepStrictEqual(await clearedResponse.json(), { ...FIXTURE, advances: [] })
})

test('la API rechaza abonos inválidos y fletes inexistentes sin modificar datos', async (t) => {
  const baseUrl = await setupApi(t)
  const validAdvances = [
    { id: 'abono-1', date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: 45000 },
  ]
  const trip: TripRecord = { ...FIXTURE, id: 'flete-abonos-validos', advances: validAdvances }

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trip),
  })
  assert.equal(createdResponse.status, 201)

  for (const invalidAdvance of [
    { id: '', date: '', category: null, concept: '', amount: null },
    { id: 'abono-2', date: '2026-02-31', category: 'toll', concept: 'Peaje', amount: 100 },
    { id: 'abono-2', date: '2026-03-14', category: 'toll', concept: 'a'.repeat(121), amount: 100 },
    { id: 'abono-2', date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: -1 },
    { id: 'abono-2', date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: '100' },
    { id: 'abono-2', date: '2026-03-14', category: 'toll', concept: 123, amount: 100 },
    { id: 'abono-2', date: '2026-03-14', category: 'fuel-cash', concept: 'Peaje', amount: 100 },
    { id: 'abono-2', date: '2026-03-14', category: 'invalida', concept: 'Peaje', amount: 100 },
    { id: 'abono-2', date: '2026-03-14', concept: 'Peaje', amount: 100 },
    { id: 'abono-2', date: '2026-03-14', category: null, concept: 'Peaje', amount: 100 },
    { id: 'abono-2', date: '2026-03-14', category: 'other', amount: 100 },
    { id: 'abono-2', date: '2026-03-14', category: 'other', concept: '', amount: 100 },
    { id: 'abono-2', date: '2026-03-14', category: 'other', concept: '   ', amount: 100 },
  ]) {
    const invalidPostResponse = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...FIXTURE, id: 'flete-abonos-invalido', advances: [invalidAdvance] }),
    })
    assert.equal(invalidPostResponse.status, 400)
    assert.deepStrictEqual(await invalidPostResponse.json(), {
      error: { message: 'Invalid trip' },
    })

    const invalidPutResponse = await fetch(`${baseUrl}/trips/${trip.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...FIXTURE,
        notes: 'No debe guardarse',
        advances: [invalidAdvance],
      }),
    })
    assert.equal(invalidPutResponse.status, 400)
    assert.deepStrictEqual(await invalidPutResponse.json(), {
      error: { message: 'Invalid trip' },
    })
  }

  const listedResponse = await fetch(`${baseUrl}/trips`)
  assert.equal(listedResponse.status, 200)
  assert.deepStrictEqual(await listedResponse.json(), [trip])

  const missingResponse = await fetch(`${baseUrl}/trips/flete-inexistente`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...FIXTURE, id: 'flete-inexistente', advances: validAdvances }),
  })
  assert.equal(missingResponse.status, 404)
  assert.deepStrictEqual(await missingResponse.json(), {
    error: { message: 'Trip not found' },
  })

  const listedAfterMissing = await fetch(`${baseUrl}/trips`)
  assert.equal(listedAfterMissing.status, 200)
  assert.deepStrictEqual(await listedAfterMissing.json(), [trip])
})

test('el manejador central traduce conflictos de dominio a 409 con los cuerpos de la API', async (t) => {
  const testDatabase = await createTestDatabase('test_trip_conflicts')
  t.after(async () => {
    await testDatabase.drop()
  })
  const { id: _id, ...updateBody } = FIXTURE
  const cases = [
    {
      error: new TripFinishedError(),
      path: `/trips/${FIXTURE.id}`,
      body: updateBody,
      expected: 'Trip is finished',
    },
    {
      error: new TripFinishedError(),
      path: '/expenses',
      body: { expenses: [] },
      expected: 'Trip is finished',
    },
    {
      error: new TripFinishedError(),
      path: '/trips/flete-a/expenses',
      body: { expenses: [] },
      expected: 'Trip is finished',
    },
    {
      error: new ExpenseTripConflictError('gasto-1'),
      path: '/trips/flete-a/expenses',
      body: { expenses: [] },
      expected: 'Expense id belongs to another trip',
    },
  ]

  for (const testCase of cases) {
    const control = { armed: false }
    const database = createTestDatabaseProxy(
      testDatabase.database,
      ({ operation }) => (operation === 'transaction' ? testCase.error : undefined),
      control,
    )
    const server = await startTestServer(createApp(database))
    await installTestSession(t, server.baseUrl)
    control.armed = true

    try {
      const response = await fetch(`${server.baseUrl}${testCase.path}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testCase.body),
      })
      assert.equal(response.status, 409)
      assert.deepStrictEqual(await response.json(), {
        error: { message: testCase.expected },
      })
    } finally {
      await server.close()
    }
  }
})

test('el manejador central traduce TripAlreadyExistsError a 409 y TripNotFoundError a 404', async (t) => {
  const testDatabase = await createTestDatabase('test_trip_domain_errors')
  t.after(async () => {
    await testDatabase.drop()
  })
  const cases = [
    {
      method: 'POST',
      path: '/trips',
      body: FIXTURE,
      error: new TripAlreadyExistsError(),
      status: 409,
      expected: 'Trip already exists',
    },
    {
      method: 'PUT',
      path: '/trips/flete-a/expenses',
      body: { expenses: [] },
      error: new TripNotFoundError(),
      status: 404,
      expected: 'Trip not found',
    },
  ]

  for (const testCase of cases) {
    const control = { armed: false }
    const database = createTestDatabaseProxy(
      testDatabase.database,
      ({ operation }) => (operation === 'transaction' ? testCase.error : undefined),
      control,
    )
    const server = await startTestServer(createApp(database))
    await installTestSession(t, server.baseUrl)
    control.armed = true

    try {
      const response = await fetch(`${server.baseUrl}${testCase.path}`, {
        method: testCase.method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testCase.body),
      })
      assert.equal(response.status, testCase.status)
      assert.deepStrictEqual(await response.json(), {
        error: { message: testCase.expected },
      })
    } finally {
      await server.close()
    }
  }
})

test('la API rechaza ids duplicados en fuelLoads y advances con 400 sin modificar datos', async (t) => {
  const baseUrl = await setupApi(t)
  const fuelLoads = [
    makeFuelLoad({ id: 'carga-1', odometer: 100, liters: 10, amount: 1000 }),
  ]
  const advances = [
    { id: 'abono-1', date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: 500 },
  ]
  const trip: TripRecord = { ...FIXTURE, id: 'flete-duplicados', fuelLoads, advances }

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trip),
  })
  assert.equal(createdResponse.status, 201)

  const invalidBodies = [
    {
      ...trip,
      id: 'flete-duplicado-nuevo',
      fuelLoads: [...fuelLoads, { ...fuelLoads[0], odometer: 200 }],
    },
    {
      ...trip,
      id: 'flete-duplicado-nuevo',
      advances: [...advances, { ...advances[0], amount: 900 }],
    },
  ]
  for (const body of invalidBodies) {
    const response = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    assert.equal(response.status, 400)
    assert.deepStrictEqual(await response.json(), {
      error: { message: 'Invalid trip' },
    })
  }

  const { id: _id, ...updateBody } = trip
  for (const body of [
    { ...updateBody, fuelLoads: [...fuelLoads, { ...fuelLoads[0], odometer: 200 }] },
    { ...updateBody, advances: [...advances, { ...advances[0], amount: 900 }] },
  ]) {
    const response = await fetch(`${baseUrl}/trips/${trip.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    assert.equal(response.status, 400)
    assert.deepStrictEqual(await response.json(), {
      error: { message: 'Invalid trip' },
    })
  }

  const listedResponse = await fetch(`${baseUrl}/trips`)
  assert.equal(listedResponse.status, 200)
  assert.deepStrictEqual(await listedResponse.json(), [trip])
})


test('la API mantiene 500 para errores no JSON y no toca la base ante JSON malformado', async (t) => {
  const testDatabase = await createTestDatabase('test_trip_unexpected_errors')
  t.after(async () => {
    await testDatabase.drop()
  })
  let dbCalls = 0
  let failure: unknown = new Error('boom')
  const control = { armed: false }
  const database = createTestDatabaseProxy(
    testDatabase.database,
    () => {
      dbCalls += 1
      return failure
    },
    control,
  )
  const server = await startTestServer(createApp(database))
  await installTestSession(t, server.baseUrl)
  control.armed = true
  t.after(() => server.close())
  const baseUrl = server.baseUrl

  const malformed = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"id": ',
  })
  assert.equal(malformed.status, 400)
  assert.deepStrictEqual(await malformed.json(), { error: { message: 'Invalid JSON' } })
  assert.equal(dbCalls, 0)

  const generic = await fetch(`${baseUrl}/trips`)
  assert.equal(generic.status, 500)
  assert.deepStrictEqual(await generic.json(), { error: { message: 'Internal Server Error' } })

  failure = new SyntaxError('not body-parser')
  const plainSyntax = await fetch(`${baseUrl}/trips`)
  assert.equal(plainSyntax.status, 500)
  assert.deepStrictEqual(await plainSyntax.json(), {
    error: { message: 'Internal Server Error' },
  })
})

test('la API termina y reabre un flete de forma idempotente y valida body e inexistente', async (t) => {
  const baseUrl = await setupApi(t)
  const fuelLoads = [
    makeFuelLoad({
      id: 'carga-fin',
      odometer: 100,
      liters: 10,
      amount: 1000,
      paymentMethod: 'cash',
      fuelGuide: 'G-FIN',
    }),
  ]
  const advances = [
    { id: 'abono-fin', date: '2026-03-14', category: 'toll', concept: 'Peaje', amount: 500 },
  ]
  const trip: TripRecord = { ...FIXTURE, id: 'flete-finish', fuelLoads, advances }

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trip),
  })
  assert.equal(createdResponse.status, 201)
  assert.deepStrictEqual(await createdResponse.json(), trip)

  const finishedTrip: TripRecord = { ...trip, finished: true }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const finishResponse = await fetch(`${baseUrl}/trips/${trip.id}/finished`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ finished: true }),
    })
    assert.equal(finishResponse.status, 200)
    assert.deepStrictEqual(await finishResponse.json(), finishedTrip)
  }

  const fetchedFinished = await fetch(`${baseUrl}/trips/${trip.id}`)
  assert.equal(fetchedFinished.status, 200)
  assert.deepStrictEqual(await fetchedFinished.json(), finishedTrip)

  const listedFinished = await fetch(`${baseUrl}/trips`)
  assert.equal(listedFinished.status, 200)
  assert.deepStrictEqual(await listedFinished.json(), [finishedTrip])

  for (const invalidBody of [{}, { finished: 'true' }, { finished: null }, { finished: 1 }]) {
    const invalidResponse = await fetch(`${baseUrl}/trips/${trip.id}/finished`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(invalidBody),
    })
    assert.equal(invalidResponse.status, 400)
    assert.deepStrictEqual(await invalidResponse.json(), {
      error: { message: 'Invalid trip' },
    })
  }

  const stillFinished = await fetch(`${baseUrl}/trips/${trip.id}`)
  assert.equal(stillFinished.status, 200)
  assert.deepStrictEqual(await stillFinished.json(), finishedTrip)

  const missingResponse = await fetch(`${baseUrl}/trips/flete-inexistente/finished`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ finished: true }),
  })
  assert.equal(missingResponse.status, 404)
  assert.deepStrictEqual(await missingResponse.json(), {
    error: { message: 'Trip not found' },
  })

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const reopenResponse = await fetch(`${baseUrl}/trips/${trip.id}/finished`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ finished: false }),
    })
    assert.equal(reopenResponse.status, 200)
    assert.deepStrictEqual(await reopenResponse.json(), trip)
  }

  const fetchedReopened = await fetch(`${baseUrl}/trips/${trip.id}`)
  assert.equal(fetchedReopened.status, 200)
  assert.deepStrictEqual(await fetchedReopened.json(), trip)

  const listedReopened = await fetch(`${baseUrl}/trips`)
  assert.equal(listedReopened.status, 200)
  assert.deepStrictEqual(await listedReopened.json(), [trip])
})

test('la API bloquea PUT /trips/:id con 409 mientras el flete está terminado y reabrir restaura edits', async (t) => {
  const baseUrl = await setupApi(t)
  const { id: _id, finished: _finished, fuelLoads: _loads, advances: _advances, ...core } = FIXTURE

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(FIXTURE),
  })
  assert.equal(createdResponse.status, 201)

  const regularUpdate = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...core, notes: 'Antes de terminar', finished: true }),
  })
  assert.equal(regularUpdate.status, 200)
  const updatedBeforeFinish: TripRecord = {
    ...FIXTURE,
    notes: 'Antes de terminar',
  }
  assert.deepStrictEqual(await regularUpdate.json(), updatedBeforeFinish)

  const finishResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}/finished`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ finished: true }),
  })
  assert.equal(finishResponse.status, 200)
  const finishedTrip: TripRecord = { ...updatedBeforeFinish, finished: true }
  assert.deepStrictEqual(await finishResponse.json(), finishedTrip)

  const blockedUpdate = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...core, notes: 'No debe guardarse' }),
  })
  assert.equal(blockedUpdate.status, 409)
  assert.deepStrictEqual(await blockedUpdate.json(), {
    error: { message: 'Trip is finished' },
  })

  const invalidWhileFinished = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...core, date: '2026-02-31' }),
  })
  assert.equal(invalidWhileFinished.status, 400)
  assert.deepStrictEqual(await invalidWhileFinished.json(), {
    error: { message: 'Invalid trip' },
  })

  const fetchedFinished = await fetch(`${baseUrl}/trips/${FIXTURE.id}`)
  assert.equal(fetchedFinished.status, 200)
  assert.deepStrictEqual(await fetchedFinished.json(), finishedTrip)

  const reopenResponse = await fetch(`${baseUrl}/trips/${FIXTURE.id}/finished`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ finished: false }),
  })
  assert.equal(reopenResponse.status, 200)
  assert.deepStrictEqual(await reopenResponse.json(), updatedBeforeFinish)

  const reopenedUpdate = await fetch(`${baseUrl}/trips/${FIXTURE.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...core, notes: 'Reabierto y editado' }),
  })
  assert.equal(reopenedUpdate.status, 200)
  assert.deepStrictEqual(await reopenedUpdate.json(), {
    ...FIXTURE,
    notes: 'Reabierto y editado',
  })
})


test('la API valida los campos nuevos de carga: método, fecha no futura, guía y carga vacía', async (t) => {
  const baseUrl = await setupApi(t)
  const tomorrowDate = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`)
  tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1)
  const tomorrow = tomorrowDate.toISOString().slice(0, 10)

  const invalidLoads = [
    makeFuelLoad({ paymentMethod: null }),
    makeFuelLoad({ fuelDate: null }),
    makeFuelLoad({ fuelDate: '2026-02-31' }),
    makeFuelLoad({ fuelDate: tomorrow }),
    makeFuelLoad({ fuelGuide: null }),
    makeFuelLoad({ fuelGuide: '   ' }),
    makeFuelLoad({ fuelGuide: 'g'.repeat(41) }),
    {
      id: 'carga-sin-metodo',
      odometer: 100,
      liters: 10,
      amount: 1000,
    },
  ]
  for (const load of invalidLoads) {
    const response = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...FIXTURE, id: 'flete-carga-invalida', fuelLoads: [load] }),
    })
    assert.equal(response.status, 400)
    assert.deepStrictEqual(await response.json(), {
      error: { message: 'Invalid trip' },
    })
  }

  const emptyLoad = {
    id: 'carga-vacia',
    odometer: null,
    liters: null,
    amount: null,
    paymentMethod: null,
    fuelDate: null,
    fuelGuide: null,
    creditPaid: false,
    creditPaidAt: null,
  }
  const accepted = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...FIXTURE, id: 'flete-carga-vacia', fuelLoads: [emptyLoad] }),
  })
  assert.equal(accepted.status, 201)
  assert.deepStrictEqual(((await accepted.json()) as TripRecord).fuelLoads, [emptyLoad])

  const trimmed = makeFuelLoad({ fuelGuide: '  G-TRIM  ' })
  const trimmedResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...FIXTURE, id: 'flete-carga-trim', fuelLoads: [trimmed] }),
  })
  assert.equal(trimmedResponse.status, 201)
  assert.equal(
    ((await trimmedResponse.json()) as TripRecord).fuelLoads[0]?.fuelGuide,
    'G-TRIM',
  )

  const listed = (await (await fetch(`${baseUrl}/trips`)).json()) as TripRecord[]
  assert.deepStrictEqual(
    listed.map((trip) => trip.id).sort(),
    ['flete-carga-trim', 'flete-carga-vacia'],
  )
})

test('la API responde 409 con FUEL_GUIDE_DUPLICATE ante guías repetidas por flete y permite la misma guía en otro flete', async (t) => {
  const baseUrl = await setupApi(t)
  const duplicateBody = {
    ...FIXTURE,
    id: 'flete-guia-duplicada',
    fuelLoads: [
      makeFuelLoad({ id: 'carga-1', fuelGuide: 'G-001' }),
      makeFuelLoad({ id: 'carga-2', fuelGuide: '  g-001  ' }),
    ],
  }
  const duplicateResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(duplicateBody),
  })
  assert.equal(duplicateResponse.status, 409)
  assert.deepStrictEqual(await duplicateResponse.json(), {
    error: {
      code: 'FUEL_GUIDE_DUPLICATE',
      message: 'Fuel guide must be unique within a trip',
    },
  })
  assert.deepStrictEqual(await (await fetch(`${baseUrl}/trips`)).json(), [])

  const trip: TripRecord = {
    ...FIXTURE,
    id: 'flete-guia-unica',
    fuelLoads: [makeFuelLoad({ fuelGuide: 'G-001' })],
  }
  assert.equal(
    (
      await fetch(`${baseUrl}/trips`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(trip),
      })
    ).status,
    201,
  )
  const otherTrip: TripRecord = {
    ...FIXTURE,
    id: 'flete-guia-otro',
    updatedAt: '2026-03-15T10:00:00.000Z',
    fuelLoads: [makeFuelLoad({ fuelGuide: 'g-001' })],
  }
  assert.equal(
    (
      await fetch(`${baseUrl}/trips`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(otherTrip),
      })
    ).status,
    201,
  )

  const { id: _id, ...updateBody } = trip
  const duplicateUpdate = await fetch(`${baseUrl}/trips/${trip.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...updateBody,
      notes: 'No debe guardarse',
      fuelLoads: [
        makeFuelLoad({ id: 'carga-1', fuelGuide: 'G-DUP' }),
        makeFuelLoad({ id: 'carga-2', fuelGuide: 'g-dup' }),
      ],
    }),
  })
  assert.equal(duplicateUpdate.status, 409)
  assert.deepStrictEqual(await duplicateUpdate.json(), {
    error: {
      code: 'FUEL_GUIDE_DUPLICATE',
      message: 'Fuel guide must be unique within a trip',
    },
  })
  const unchanged = (await (await fetch(`${baseUrl}/trips/${trip.id}`)).json()) as TripRecord
  assert.deepStrictEqual(unchanged, trip)
})

test('la API exige método, fecha y guía al terminar cargas con contenido y permite cargas vacías', async (t) => {
  const { baseUrl, database } = await setupApiWithDatabase(t)

  for (const [caseId, column, expectedMessage] of [
    [
      'flete-finish-sin-metodo',
      'payment_method',
      'Fuel load payment method is required',
    ],
    ['flete-finish-sin-fecha', 'fuel_date', 'Fuel load date is required'],
    ['flete-finish-sin-guia', 'fuel_guide', 'Fuel load guide is required'],
  ] as const) {
    const trip: TripRecord = { ...FIXTURE, id: caseId, fuelLoads: [makeFuelLoad()] }
    const created = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(trip),
    })
    assert.equal(created.status, 201)
    await database.execute(
      sql`UPDATE fuel_loads SET ${sql.identifier(column)} = NULL WHERE trip_id = ${caseId}`,
    )

    const rejected = await fetch(`${baseUrl}/trips/${caseId}/finished`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ finished: true }),
    })
    assert.equal(rejected.status, 400)
    assert.deepStrictEqual(await rejected.json(), {
      error: { message: expectedMessage },
    })
    assert.equal(
      ((await (await fetch(`${baseUrl}/trips/${caseId}`)).json()) as TripRecord).finished,
      false,
    )
  }

  const emptyLoad = {
    id: 'carga-vacia-fin',
    odometer: null,
    liters: null,
    amount: null,
    paymentMethod: null,
    fuelDate: null,
    fuelGuide: null,
    creditPaid: false,
    creditPaidAt: null,
  }
  const emptyTrip: TripRecord = {
    ...FIXTURE,
    id: 'flete-finish-carga-vacia',
    fuelLoads: [emptyLoad],
  }
  assert.equal(
    (
      await fetch(`${baseUrl}/trips`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(emptyTrip),
      })
    ).status,
    201,
  )
  const finished = await fetch(`${baseUrl}/trips/${emptyTrip.id}/finished`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ finished: true }),
  })
  assert.equal(finished.status, 200)
  assert.equal(((await finished.json()) as TripRecord).finished, true)

  const reopened = await fetch(`${baseUrl}/trips/${emptyTrip.id}/finished`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ finished: false }),
  })
  assert.equal(reopened.status, 200)
  assert.deepStrictEqual(await reopened.json(), emptyTrip)
})

test('la API alterna Pagado en cargas de crédito, conserva la fecha al repetir y permite fletes terminados', async (t) => {
  const baseUrl = await setupApi(t)
  const shellLoad = makeFuelLoad({
    id: 'carga-shell',
    paymentMethod: 'shell',
    fuelGuide: 'G-SHELL',
  })
  const copecLoad = makeFuelLoad({
    id: 'carga-copec',
    paymentMethod: 'copec',
    fuelGuide: 'G-COPEC',
  })
  const cashLoad = makeFuelLoad({
    id: 'carga-cash',
    paymentMethod: 'cash',
    fuelGuide: 'G-CASH',
  })
  const trip: TripRecord = {
    ...FIXTURE,
    id: 'flete-creditos',
    fuelLoads: [shellLoad, copecLoad, cashLoad],
  }
  const created = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(trip),
  })
  assert.equal(created.status, 201)

  const finish = await fetch(`${baseUrl}/trips/${trip.id}/finished`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ finished: true }),
  })
  assert.equal(finish.status, 200)
  const finishedTrip = (await finish.json()) as TripRecord

  const paidAt = '2026-03-15T10:00:00.000Z'
  const paidResponse = await fetch(
    `${baseUrl}/trips/${trip.id}/fuel-loads/${shellLoad.id}/credit`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paid: true, paidAt }),
    },
  )
  assert.equal(paidResponse.status, 200)
  const paidTrip = (await paidResponse.json()) as TripRecord
  assert.deepStrictEqual(paidTrip, {
    ...finishedTrip,
    fuelLoads: [
      { ...shellLoad, creditPaid: true, creditPaidAt: paidAt },
      copecLoad,
      cashLoad,
    ],
  })

  const idempotentResponse = await fetch(
    `${baseUrl}/trips/${trip.id}/fuel-loads/${shellLoad.id}/credit`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paid: true, paidAt: '2026-03-16T10:00:00.000Z' }),
    },
  )
  assert.equal(idempotentResponse.status, 200)
  const idempotentTrip = (await idempotentResponse.json()) as TripRecord
  assert.equal(idempotentTrip.fuelLoads[0]?.creditPaidAt, paidAt)

  const copecPaid = await fetch(
    `${baseUrl}/trips/${trip.id}/fuel-loads/${copecLoad.id}/credit`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paid: true, paidAt }),
    },
  )
  assert.equal(copecPaid.status, 200)
  assert.equal(((await copecPaid.json()) as TripRecord).fuelLoads[1]?.creditPaid, true)

  const pendingResponse = await fetch(
    `${baseUrl}/trips/${trip.id}/fuel-loads/${shellLoad.id}/credit`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paid: false, paidAt: null }),
    },
  )
  assert.equal(pendingResponse.status, 200)
  const pendingTrip = (await pendingResponse.json()) as TripRecord
  assert.equal(pendingTrip.fuelLoads[0]?.creditPaid, false)
  assert.equal(pendingTrip.fuelLoads[0]?.creditPaidAt, null)
  assert.equal(pendingTrip.finished, true)

  const stillFinishedUpdate = await fetch(`${baseUrl}/trips/${trip.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...FIXTURE, notes: 'Bloqueado' }),
  })
  assert.equal(stillFinishedUpdate.status, 409)

  const cashRejected = await fetch(
    `${baseUrl}/trips/${trip.id}/fuel-loads/${cashLoad.id}/credit`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paid: true, paidAt }),
    },
  )
  assert.equal(cashRejected.status, 409)
  assert.deepStrictEqual(await cashRejected.json(), {
    error: {
      code: 'FUEL_LOAD_NOT_CREDIT_METHOD',
      message: 'Fuel load payment method does not support credit',
    },
  })

  for (const [body, status] of [
    [{ paid: true }, 400],
    [{ paid: true, paidAt: 'no-es-iso' }, 400],
    [{ paid: true, paidAt: null }, 400],
    [{ paid: 'true', paidAt }, 400],
    [{}, 400],
  ] as const) {
    const invalid = await fetch(
      `${baseUrl}/trips/${trip.id}/fuel-loads/${shellLoad.id}/credit`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
    )
    assert.equal(invalid.status, status)
    assert.deepStrictEqual(await invalid.json(), {
      error: { code: 'INVALID_FUEL_CREDIT', message: 'Invalid fuel credit' },
    })
  }

  const missingLoad = await fetch(
    `${baseUrl}/trips/${trip.id}/fuel-loads/carga-inexistente/credit`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paid: true, paidAt }),
    },
  )
  assert.equal(missingLoad.status, 404)
  assert.deepStrictEqual(await missingLoad.json(), {
    error: { message: 'Fuel load not found' },
  })

  const missingTrip = await fetch(
    `${baseUrl}/trips/flete-inexistente/fuel-loads/${shellLoad.id}/credit`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paid: true, paidAt }),
    },
  )
  assert.equal(missingTrip.status, 404)
  assert.deepStrictEqual(await missingTrip.json(), {
    error: { message: 'Trip not found' },
  })

  const fetched = (await (await fetch(`${baseUrl}/trips/${trip.id}`)).json()) as TripRecord
  assert.deepStrictEqual(fetched, pendingTrip)
})

test('el endpoint de crédito responde 404 en fletes en papelera y conserva el estado Pagado al restaurar', async (t) => {
  const baseUrl = await setupApi(t)
  const load = makeFuelLoad({ paymentMethod: 'copec', fuelGuide: 'G-TRASH' })
  const trip: TripRecord = { ...FIXTURE, id: 'flete-credito-trash', fuelLoads: [load] }
  assert.equal(
    (
      await fetch(`${baseUrl}/trips`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(trip),
      })
    ).status,
    201,
  )
  const paidAt = '2026-03-15T10:00:00.000Z'
  const paid = await fetch(`${baseUrl}/trips/${trip.id}/fuel-loads/${load.id}/credit`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paid: true, paidAt }),
  })
  assert.equal(paid.status, 200)

  const deleted = await fetch(`${baseUrl}/trips/${trip.id}`, { method: 'DELETE' })
  assert.equal(deleted.status, 204)

  const blocked = await fetch(`${baseUrl}/trips/${trip.id}/fuel-loads/${load.id}/credit`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paid: false }),
  })
  assert.equal(blocked.status, 404)
  assert.deepStrictEqual(await blocked.json(), {
    error: { message: 'Trip not found' },
  })

  const trash = (await (await fetch(`${baseUrl}/trips/trash`)).json()) as TripRecord[]
  assert.equal(trash[0]?.fuelLoads[0]?.creditPaid, true)
  assert.equal(trash[0]?.fuelLoads[0]?.creditPaidAt, paidAt)

  const restored = await fetch(`${baseUrl}/trips/${trip.id}/restore`, { method: 'POST' })
  assert.equal(restored.status, 200)
  const restoredTrip = (await restored.json()) as TripRecord
  assert.equal(restoredTrip.fuelLoads[0]?.creditPaid, true)
  assert.equal(restoredTrip.fuelLoads[0]?.creditPaidAt, paidAt)

  const pending = await fetch(`${baseUrl}/trips/${trip.id}/fuel-loads/${load.id}/credit`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ paid: false }),
  })
  assert.equal(pending.status, 200)
  assert.equal(((await pending.json()) as TripRecord).fuelLoads[0]?.creditPaid, false)
})
