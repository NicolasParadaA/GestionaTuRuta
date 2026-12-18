import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { createApp } from '../../src/app.js'
import type { TripRecord } from '../../src/features/fletes/tripRepository.js'
import { createTestDatabase } from '../support/testDatabase.js'
import { startTestServer } from '../support/testServer.js'

const FIXTURE: TripRecord = {
  id: 'flete-api-1',
  updatedAt: '2026-03-14T10:00:00.000Z',
  date: '2026-03-14',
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

const EMPTY_TRIP: TripRecord = {
  id: 'flete-vacio-1',
  updatedAt: '2026-03-14T10:00:00.000Z',
  date: '',
  guide: '',
  origin: '',
  destination: '',
  product: '',
  weight: null,
  startOdometer: null,
  endOdometer: null,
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

async function setupApi(t: TestContext): Promise<string> {
  const testDatabase = await createTestDatabase('test_fletes_api')
  const server = await startTestServer(createApp(testDatabase.database))

  t.after(async () => {
    await server.close()
    await testDatabase.drop()
  })

  return server.baseUrl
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
      fuelLoads: [{ id: 'carga-1' }],
      advances: [{ id: 'abono-1' }],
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

test('la API documenta el error JSON actual ante un id duplicado', async (t) => {
  const baseUrl = await setupApi(t)

  const createdResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(FIXTURE),
  })
  assert.equal(createdResponse.status, 201)

  // El id repetido viola la primary key y hoy cae en el manejador genérico:
  // 500 con envelope JSON, sin semántica de conflicto inventada.
  const duplicateResponse = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(FIXTURE),
  })
  assert.equal(duplicateResponse.status, 500)
  assert.deepStrictEqual(await duplicateResponse.json(), {
    error: { message: 'Internal Server Error' },
  })

  const listedResponse = await fetch(`${baseUrl}/trips`)
  assert.equal(listedResponse.status, 200)
  assert.deepStrictEqual(await listedResponse.json(), [FIXTURE])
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

test('la API lista múltiples fletes sin depender del orden SQL', async (t) => {
  const baseUrl = await setupApi(t)
  const fixtures = [FIXTURE, SECOND_FIXTURE]

  for (const fixture of fixtures) {
    const response = await fetch(`${baseUrl}/trips`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fixture),
    })
    assert.equal(response.status, 201)
  }

  const listedResponse = await fetch(`${baseUrl}/trips`)
  assert.equal(listedResponse.status, 200)
  const listed = (await listedResponse.json()) as TripRecord[]

  assert.equal(listed.length, 2)
  const byId = (a: TripRecord, b: TripRecord) => a.id.localeCompare(b.id)
  assert.deepStrictEqual([...listed].sort(byId), [...fixtures].sort(byId))
})

test('la API mantiene 500 para errores no JSON y no toca la base ante JSON malformado', async (t) => {
  let dbCalls = 0
  let failure: unknown = new Error('boom')
  const database = {
    select: () => ({
      from: () => {
        dbCalls += 1
        throw failure
      },
    }),
    insert: () => {
      dbCalls += 1
      throw new Error('unexpected insert')
    },
  } as unknown as Parameters<typeof createApp>[0]
  const server = await startTestServer(createApp(database))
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
