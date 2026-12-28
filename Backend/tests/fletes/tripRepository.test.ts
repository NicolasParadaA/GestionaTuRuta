import assert from 'node:assert/strict'
import test from 'node:test'
import { sql } from 'drizzle-orm'
import { TripAlreadyExistsError, TripFinishedError } from '../../src/features/fletes/domainErrors.js'
import {
  createTrip,
  getTripById,
  listTrips,
  saveTrip,
  setTripFinished,
  updateTrip,
} from '../../src/features/fletes/tripRepository.js'
import type { TripRecord } from '../../src/features/fletes/tripMappers.js'
import { TEST_AUTH_USER_ID } from '../support/auth.js'
import { createTestDatabase } from '../support/testDatabase.js'

const OWNER = TEST_AUTH_USER_ID

const FIXTURE_CORE = {
  id: 'flete-integracion-1',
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
}

const FIXTURE: TripRecord = {
  ...FIXTURE_CORE,
  finished: false,
  fuelLoads: [],
  advances: [],
}

test('el repositorio PostgreSQL guarda y lista un flete', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const saved = await saveTrip(testDatabase.database, OWNER, FIXTURE_CORE)
  assert.deepStrictEqual(saved, FIXTURE)

  const listed = await listTrips(testDatabase.database, OWNER)
  assert.deepStrictEqual(listed, [FIXTURE])
})

test('el repositorio lista fletes en orden updated_at DESC, id ASC de forma estable', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const older = { ...FIXTURE_CORE, id: 'flete-b', updatedAt: '2026-03-13T10:00:00.000Z' }
  const tieA = { ...FIXTURE_CORE, id: 'flete-a', updatedAt: '2026-03-14T10:00:00.000Z' }
  const tieC = { ...FIXTURE_CORE, id: 'flete-c', updatedAt: '2026-03-14T10:00:00.000Z' }
  const newest = { ...FIXTURE_CORE, id: 'flete-z', updatedAt: '2026-03-15T10:00:00.000Z' }

  for (const trip of [older, tieC, newest, tieA]) {
    await saveTrip(testDatabase.database, OWNER, trip)
  }

  const expectedIds = ['flete-z', 'flete-a', 'flete-c', 'flete-b']
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const listed = await listTrips(testDatabase.database, OWNER)
    assert.deepStrictEqual(listed.map((trip) => trip.id), expectedIds)
  }
})

test('el repositorio obtiene y actualiza un flete y devuelve null si no existe', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  assert.equal(await getTripById(testDatabase.database, OWNER, FIXTURE.id), null)

  await saveTrip(testDatabase.database, OWNER, FIXTURE_CORE)
  assert.deepStrictEqual(await getTripById(testDatabase.database, OWNER, FIXTURE.id), FIXTURE)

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
    freightValue: 1000000,
    finished: false,
    fuelLoads: [],
    advances: [],
  }

  const updated = await updateTrip(testDatabase.database, OWNER, FIXTURE.id, updatedFields)
  assert.deepStrictEqual(updated, expectedUpdated)
  assert.deepStrictEqual(await getTripById(testDatabase.database, OWNER, FIXTURE.id), expectedUpdated)

  const missingUpdate = await updateTrip(
    testDatabase.database,
    OWNER,
    'flete-inexistente',
    updatedFields,
  )
  assert.equal(missingUpdate, null)
  assert.equal(await getTripById(testDatabase.database, OWNER, 'flete-inexistente'), null)
  assert.deepStrictEqual(await listTrips(testDatabase.database, OWNER), [expectedUpdated])
})

test('el repositorio guarda, lista y reemplaza cargas de combustible en orden', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const fuelLoads = [
    { id: 'carga-c', odometer: 104300.5, liters: 35.5, amount: 48000, paymentMethod: null },
    { id: 'carga-a', odometer: null, liters: 10, amount: null, paymentMethod: null },
    { id: 'carga-b', odometer: 104400, liters: null, amount: 25000, paymentMethod: null },
  ]
  const expectedSaved: TripRecord = { ...FIXTURE, fuelLoads }

  const saved = await saveTrip(testDatabase.database, OWNER, { ...FIXTURE_CORE, fuelLoads })
  assert.deepStrictEqual(saved, expectedSaved)
  assert.deepStrictEqual(await getTripById(testDatabase.database, OWNER, FIXTURE.id), expectedSaved)
  assert.deepStrictEqual(await listTrips(testDatabase.database, OWNER), [expectedSaved])

  const replacement = [
    { id: 'carga-b', odometer: 104450, liters: 20, amount: 30000, paymentMethod: null },
    { id: 'carga-d', odometer: null, liters: null, amount: null, paymentMethod: null },
  ]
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
  const expectedReplaced: TripRecord = {
    ...updatedFields,
    id: FIXTURE.id,
    freightValue: 1000000,
    finished: false,
    fuelLoads: replacement,
    advances: [],
  }

  const replaced = await updateTrip(testDatabase.database, OWNER, FIXTURE.id, {
    ...updatedFields,
    fuelLoads: replacement,
  })
  assert.deepStrictEqual(replaced, expectedReplaced)
  assert.deepStrictEqual(
    await getTripById(testDatabase.database, OWNER, FIXTURE.id),
    expectedReplaced,
  )

  const preserved = await updateTrip(testDatabase.database, OWNER, FIXTURE.id, {
    ...updatedFields,
    notes: 'Sin tocar cargas',
  })
  assert.deepStrictEqual(preserved, {
    ...expectedReplaced,
    notes: 'Sin tocar cargas',
  })
  assert.deepStrictEqual(await getTripById(testDatabase.database, OWNER, FIXTURE.id), {
    ...expectedReplaced,
    notes: 'Sin tocar cargas',
  })

  const cleared = await updateTrip(testDatabase.database, OWNER, FIXTURE.id, {
    ...updatedFields,
    fuelLoads: [],
  })
  assert.deepStrictEqual(cleared, { ...expectedReplaced, fuelLoads: [] })
  assert.deepStrictEqual(await getTripById(testDatabase.database, OWNER, FIXTURE.id), {
    ...expectedReplaced,
    fuelLoads: [],
  })
  assert.deepStrictEqual(await listTrips(testDatabase.database, OWNER), [
    { ...expectedReplaced, fuelLoads: [] },
  ])
})

test('el repositorio guarda, lista y reemplaza abonos en orden', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const advances = [
    { id: 'abono-c', date: '2026-03-14', concept: 'Peaje y petróleo', amount: 45000 },
    { id: 'abono-a', date: '', concept: '', amount: null },
    { id: 'abono-b', date: '2026-03-15', concept: 'Almuerzo', amount: 12000.5 },
  ]
  const expectedSaved: TripRecord = { ...FIXTURE, advances }

  const saved = await saveTrip(testDatabase.database, OWNER, { ...FIXTURE_CORE, advances })
  assert.deepStrictEqual(saved, expectedSaved)
  assert.deepStrictEqual(await getTripById(testDatabase.database, OWNER, FIXTURE.id), expectedSaved)
  assert.deepStrictEqual(await listTrips(testDatabase.database, OWNER), [expectedSaved])

  const replacement = [
    { id: 'abono-c', date: '2026-03-16', concept: 'Peaje corregido', amount: 50000 },
    { id: 'abono-d', date: '', concept: 'Estacionamiento', amount: null },
  ]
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
  const expectedReplaced: TripRecord = {
    ...updatedFields,
    id: FIXTURE.id,
    freightValue: 1000000,
    finished: false,
    fuelLoads: [],
    advances: replacement,
  }

  const replaced = await updateTrip(testDatabase.database, OWNER, FIXTURE.id, {
    ...updatedFields,
    advances: replacement,
  })
  assert.deepStrictEqual(replaced, expectedReplaced)
  assert.deepStrictEqual(
    await getTripById(testDatabase.database, OWNER, FIXTURE.id),
    expectedReplaced,
  )

  const preserved = await updateTrip(testDatabase.database, OWNER, FIXTURE.id, {
    ...updatedFields,
    notes: 'Sin tocar abonos',
  })
  assert.deepStrictEqual(preserved, {
    ...expectedReplaced,
    notes: 'Sin tocar abonos',
  })
  assert.deepStrictEqual(await getTripById(testDatabase.database, OWNER, FIXTURE.id), {
    ...expectedReplaced,
    notes: 'Sin tocar abonos',
  })

  const cleared = await updateTrip(testDatabase.database, OWNER, FIXTURE.id, {
    ...updatedFields,
    advances: [],
  })
  assert.deepStrictEqual(cleared, { ...expectedReplaced, advances: [] })
  assert.deepStrictEqual(await getTripById(testDatabase.database, OWNER, FIXTURE.id), {
    ...expectedReplaced,
    advances: [],
  })
  assert.deepStrictEqual(await listTrips(testDatabase.database, OWNER), [
    { ...expectedReplaced, advances: [] },
  ])
})

test('updateTrip permite reemplazar solo cargas o abonos sin campos del núcleo', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  await saveTrip(testDatabase.database, OWNER, FIXTURE_CORE)
  const before = await getTripById(testDatabase.database, OWNER, FIXTURE.id)
  assert.ok(before !== null)

  const loads = [{ id: 'carga-solo', odometer: 100, liters: 10, amount: 1000, paymentMethod: null }]
  const childOnly = { fuelLoads: loads } as unknown as Parameters<typeof updateTrip>[3]
  const updated = await updateTrip(testDatabase.database, OWNER, FIXTURE.id, childOnly)
  assert.deepStrictEqual(updated, { ...before, fuelLoads: loads })

  const missing = await updateTrip(testDatabase.database, OWNER, 'flete-inexistente', childOnly)
  assert.equal(missing, null)
})

test('el repositorio no crea cargas ni abonos al actualizar un flete inexistente', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const missing = await updateTrip(testDatabase.database, OWNER, 'flete-inexistente', {
    updatedAt: FIXTURE.updatedAt,
    date: FIXTURE.date,
    guide: FIXTURE.guide,
    origin: FIXTURE.origin,
    destination: FIXTURE.destination,
    product: FIXTURE.product,
    weight: FIXTURE.weight,
    startOdometer: FIXTURE.startOdometer,
    endOdometer: FIXTURE.endOdometer,
    departure: FIXTURE.departure,
    arrival: FIXTURE.arrival,
    notes: FIXTURE.notes,
    fuelLoads: [{ id: 'carga-huerfana', odometer: 100, liters: 10, amount: 1000 }],
    advances: [{ id: 'abono-huerfano', date: '', concept: '', amount: null }],
  })

  assert.equal(missing, null)
  assert.deepStrictEqual(await listTrips(testDatabase.database, OWNER), [])
})

test('el repositorio crea fletes con finished false por defecto y termina o reabre de forma idempotente', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const saved = await saveTrip(testDatabase.database, OWNER, FIXTURE_CORE)
  assert.equal(saved.finished, false)
  assert.deepStrictEqual(saved, FIXTURE)

  const finishedTrip: TripRecord = { ...FIXTURE, finished: true }
  assert.deepStrictEqual(
    await setTripFinished(testDatabase.database, OWNER, FIXTURE.id, true),
    finishedTrip,
  )
  assert.deepStrictEqual(
    await setTripFinished(testDatabase.database, OWNER, FIXTURE.id, true),
    finishedTrip,
  )
  assert.deepStrictEqual(
    await getTripById(testDatabase.database, OWNER, FIXTURE.id),
    finishedTrip,
  )
  assert.deepStrictEqual(await listTrips(testDatabase.database, OWNER), [finishedTrip])

  assert.deepStrictEqual(
    await setTripFinished(testDatabase.database, OWNER, FIXTURE.id, false),
    FIXTURE,
  )
  assert.deepStrictEqual(
    await setTripFinished(testDatabase.database, OWNER, FIXTURE.id, false),
    FIXTURE,
  )
  assert.deepStrictEqual(
    await getTripById(testDatabase.database, OWNER, FIXTURE.id),
    FIXTURE,
  )
  assert.equal(
    await setTripFinished(testDatabase.database, OWNER, 'flete-inexistente', true),
    null,
  )
})

test('el repositorio persiste deliveryDate, permite borrador null y rechaza terminar sin fecha', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const draftWithoutDate = { ...FIXTURE_CORE, id: 'flete-sin-entrega', deliveryDate: null }
  const savedDraft = await saveTrip(testDatabase.database, OWNER, draftWithoutDate)
  assert.equal(savedDraft.deliveryDate, null)

  await assert.rejects(
    setTripFinished(testDatabase.database, OWNER, 'flete-sin-entrega', true),
    (error: unknown) =>
      error instanceof Error && error.message === 'Trip delivery date is required',
  )
  assert.equal(
    (await getTripById(testDatabase.database, OWNER, 'flete-sin-entrega'))?.finished,
    false,
  )

  const withDate = await updateTrip(testDatabase.database, OWNER, 'flete-sin-entrega', {
    ...draftWithoutDate,
    deliveryDate: '2026-03-20',
  })
  assert.equal(withDate?.deliveryDate, '2026-03-20')
  assert.equal(withDate?.finished, false)

  const cleared = await updateTrip(testDatabase.database, OWNER, 'flete-sin-entrega', {
    ...draftWithoutDate,
    deliveryDate: null,
  })
  assert.equal(cleared?.deliveryDate, null)

  const datedAgain = await updateTrip(testDatabase.database, OWNER, 'flete-sin-entrega', {
    ...draftWithoutDate,
    deliveryDate: '2026-03-20',
  })
  assert.equal(datedAgain?.deliveryDate, '2026-03-20')
  const finished = await setTripFinished(testDatabase.database, OWNER, 'flete-sin-entrega', true)
  assert.equal(finished?.finished, true)
})

test('el repositorio persiste paymentMethod y rechaza terminar con una carga sin método', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const fuelLoads = [
    { id: 'carga-sin-metodo', odometer: 104300, liters: 35, amount: 48000, paymentMethod: null },
  ]
  const saved = await saveTrip(testDatabase.database, OWNER, {
    ...FIXTURE_CORE,
    id: 'flete-metodo',
    fuelLoads,
  })
  assert.deepStrictEqual(saved.fuelLoads, fuelLoads)

  await assert.rejects(
    setTripFinished(testDatabase.database, OWNER, 'flete-metodo', true),
    (error: unknown) =>
      error instanceof Error && error.message === 'Fuel load payment method is required',
  )
  assert.equal((await getTripById(testDatabase.database, OWNER, 'flete-metodo'))?.finished, false)

  const withMethod = [
    { id: 'carga-sin-metodo', odometer: 104300, liters: 35, amount: 48000, paymentMethod: 'shell' },
  ]
  const { id: _id, ...core } = FIXTURE_CORE
  await updateTrip(testDatabase.database, OWNER, 'flete-metodo', {
    ...core,
    fuelLoads: withMethod,
  })
  const finished = await setTripFinished(testDatabase.database, OWNER, 'flete-metodo', true)
  assert.equal(finished?.finished, true)
  assert.deepStrictEqual(finished?.fuelLoads, withMethod)
})

test('terminar de nuevo un flete histórico ya terminado no exige método ni fecha', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const loads = [
    { id: 'carga-historica', odometer: null, liters: null, amount: 587103, paymentMethod: null },
  ]
  await createTrip(testDatabase.database, OWNER, {
    ...FIXTURE_CORE,
    id: 'flete-historico',
    deliveryDate: null,
    freightValue: null,
    fuelLoads: loads,
  })
  await testDatabase.database.execute(
    sql`UPDATE trips SET finished = true WHERE id = 'flete-historico'`,
  )

  const retried = await setTripFinished(testDatabase.database, OWNER, 'flete-historico', true)
  assert.equal(retried?.finished, true)
  assert.deepStrictEqual(retried?.fuelLoads, loads)
})

test('el repositorio persiste freightValue, permite borrador null o cero y rechaza terminar sin valor positivo', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const draft = { ...FIXTURE_CORE, id: 'flete-sin-flete', freightValue: null }
  const savedDraft = await saveTrip(testDatabase.database, OWNER, draft)
  assert.equal(savedDraft.freightValue, null)

  await assert.rejects(
    setTripFinished(testDatabase.database, OWNER, 'flete-sin-flete', true),
    (error: unknown) =>
      error instanceof Error && error.message === 'Trip freight value is required',
  )
  assert.equal((await getTripById(testDatabase.database, OWNER, 'flete-sin-flete'))?.finished, false)

  const withZero = await updateTrip(testDatabase.database, OWNER, 'flete-sin-flete', {
    ...draft,
    freightValue: 0,
  })
  assert.equal(withZero?.freightValue, 0)
  await assert.rejects(
    setTripFinished(testDatabase.database, OWNER, 'flete-sin-flete', true),
    (error: unknown) =>
      error instanceof Error && error.message === 'Trip freight value is required',
  )

  const withValue = await updateTrip(testDatabase.database, OWNER, 'flete-sin-flete', {
    ...draft,
    freightValue: 1000000,
  })
  assert.equal(withValue?.freightValue, 1000000)
  const finished = await setTripFinished(testDatabase.database, OWNER, 'flete-sin-flete', true)
  assert.equal(finished?.finished, true)
  assert.equal(finished?.freightValue, 1000000)
})

test('createTrip es idempotente con el mismo contenido y rechaza distinto sin escribir', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const fuelLoads = [
    { id: 'carga-1', odometer: 104300, liters: 35, amount: 48000, paymentMethod: 'cash' },
    { id: 'carga-2', odometer: null, liters: 10, amount: null, paymentMethod: 'shell' },
  ]
  const advances = [{ id: 'abono-1', date: '2026-03-14', concept: 'Peaje', amount: 45000 }]
  const input = { ...FIXTURE_CORE, fuelLoads, advances }
  const expected: TripRecord = { ...FIXTURE, fuelLoads, advances }

  const first = await createTrip(testDatabase.database, OWNER, input)
  assert.equal(first.created, true)
  assert.deepStrictEqual(first.trip, expected)

  const retry = await createTrip(testDatabase.database, OWNER, input)
  assert.equal(retry.created, false)
  assert.deepStrictEqual(retry.trip, expected)

  const differentCases = [
    { ...input, updatedAt: '2026-03-14T10:00:00.001Z' },
    { ...input, deliveryDate: '2026-03-20' },
    { ...input, notes: 'Contenido distinto' },
    { ...input, fuelLoads: [...fuelLoads].reverse() },
    { ...input, fuelLoads: [{ ...fuelLoads[0], paymentMethod: 'copec' }, fuelLoads[1]] },
    { ...input, fuelLoads: [{ ...fuelLoads[0], odometer: 104301 }, fuelLoads[1]] },
    { ...input, advances: [{ ...advances[0], amount: 46000 }] },
  ]
  for (const different of differentCases) {
    await assert.rejects(
      createTrip(testDatabase.database, OWNER, different),
      (error: unknown) =>
        error instanceof TripAlreadyExistsError && error.message === 'Trip already exists',
    )
  }

  assert.deepStrictEqual(await listTrips(testDatabase.database, OWNER), [expected])
  assert.deepStrictEqual(await getTripById(testDatabase.database, OWNER, FIXTURE.id), expected)

  await setTripFinished(testDatabase.database, OWNER, FIXTURE.id, true)
  const finishedRetry = await createTrip(testDatabase.database, OWNER, input)
  assert.equal(finishedRetry.created, false)
  assert.deepStrictEqual(finishedRetry.trip, { ...expected, finished: true })
})

test('createTrip concurrente con el mismo id no duplica el flete ni sus hijos', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const fuelLoads = [{ id: 'carga-1', odometer: 104300, liters: 35, amount: 48000, paymentMethod: null }]
  const advances = [{ id: 'abono-1', date: '2026-03-14', concept: 'Peaje', amount: 45000 }]
  const input = { ...FIXTURE_CORE, fuelLoads, advances }
  const expected: TripRecord = { ...FIXTURE, fuelLoads, advances }

  const results = await Promise.all([
    createTrip(testDatabase.database, OWNER, input),
    createTrip(testDatabase.database, OWNER, input),
  ])

  assert.deepStrictEqual(results.map((result) => result.created).sort(), [false, true])
  for (const result of results) {
    assert.deepStrictEqual(result.trip, expected)
  }
  assert.deepStrictEqual(await listTrips(testDatabase.database, OWNER), [expected])
  assert.deepStrictEqual(await getTripById(testDatabase.database, OWNER, FIXTURE.id), expected)
})

test('updateTrip rechaza un flete terminado y reabrir restaura la edición', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const { id: _id, ...core } = FIXTURE_CORE
  const saved = await saveTrip(testDatabase.database, OWNER, FIXTURE_CORE)
  assert.equal(saved.finished, false)

  await setTripFinished(testDatabase.database, OWNER, FIXTURE.id, true)
  const finishedTrip: TripRecord = { ...FIXTURE, finished: true }

  await assert.rejects(
    updateTrip(testDatabase.database, OWNER, FIXTURE.id, {
      ...core,
      notes: 'No debe guardarse',
    }),
    (error: unknown) =>
      error instanceof TripFinishedError && error.message === 'Trip is finished',
  )

  assert.deepStrictEqual(
    await getTripById(testDatabase.database, OWNER, FIXTURE.id),
    finishedTrip,
  )
  assert.deepStrictEqual(await listTrips(testDatabase.database, OWNER), [finishedTrip])

  await setTripFinished(testDatabase.database, OWNER, FIXTURE.id, false)
  const reopened = await updateTrip(testDatabase.database, OWNER, FIXTURE.id, {
    ...core,
    notes: 'Reabierto y editado',
  })
  assert.deepStrictEqual(reopened, { ...FIXTURE, notes: 'Reabierto y editado' })
})
