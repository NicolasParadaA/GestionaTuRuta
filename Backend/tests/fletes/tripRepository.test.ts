import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getTripById,
  listTrips,
  saveTrip,
  setTripFinished,
  TripFinishedError,
  updateTrip,
  type TripRecord,
} from '../../src/features/fletes/tripRepository.js'
import { createTestDatabase } from '../support/testDatabase.js'

const FIXTURE: TripRecord = {
  id: 'flete-integracion-1',
  updatedAt: '2026-03-14T10:00:00.000Z',
  date: '2026-03-14',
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

test('el repositorio PostgreSQL guarda y lista un flete', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const { advances: _advances, ...withoutAdvances } = FIXTURE
  const saved = await saveTrip(testDatabase.database, withoutAdvances)
  assert.deepStrictEqual(saved, FIXTURE)

  const listed = await listTrips(testDatabase.database)
  assert.deepStrictEqual(listed, [FIXTURE])
})

test('el repositorio obtiene y actualiza un flete y devuelve null si no existe', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  assert.equal(await getTripById(testDatabase.database, FIXTURE.id), null)

  await saveTrip(testDatabase.database, FIXTURE)
  assert.deepStrictEqual(await getTripById(testDatabase.database, FIXTURE.id), FIXTURE)

  const updatedFields = {
    updatedAt: '2026-03-15T12:00:00.000Z',
    date: '2026-03-15',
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
    fuelLoads: [],
    advances: [],
  }

  const updated = await updateTrip(testDatabase.database, FIXTURE.id, updatedFields)
  assert.deepStrictEqual(updated, expectedUpdated)
  assert.deepStrictEqual(await getTripById(testDatabase.database, FIXTURE.id), expectedUpdated)

  const missingUpdate = await updateTrip(testDatabase.database, 'flete-inexistente', updatedFields)
  assert.equal(missingUpdate, null)
  assert.equal(await getTripById(testDatabase.database, 'flete-inexistente'), null)
  assert.deepStrictEqual(await listTrips(testDatabase.database), [expectedUpdated])
})

test('el repositorio guarda, lista y reemplaza cargas de combustible en orden', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const fuelLoads = [
    { id: 'carga-c', odometer: 104300.5, liters: 35.5, amount: 48000 },
    { id: 'carga-a', odometer: null, liters: 10, amount: null },
    { id: 'carga-b', odometer: 104400, liters: null, amount: 25000 },
  ]
  const expectedSaved: TripRecord = { ...FIXTURE, fuelLoads }

  const saved = await saveTrip(testDatabase.database, { ...FIXTURE, fuelLoads })
  assert.deepStrictEqual(saved, expectedSaved)
  assert.deepStrictEqual(await getTripById(testDatabase.database, FIXTURE.id), expectedSaved)
  assert.deepStrictEqual(await listTrips(testDatabase.database), [expectedSaved])

  const replacement = [
    { id: 'carga-b', odometer: 104450, liters: 20, amount: 30000 },
    { id: 'carga-d', odometer: null, liters: null, amount: null },
  ]
  const updatedFields = {
    updatedAt: '2026-03-15T12:00:00.000Z',
    date: '2026-03-15',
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
    finished: false,
    fuelLoads: replacement,
    advances: [],
  }

  const replaced = await updateTrip(testDatabase.database, FIXTURE.id, {
    ...updatedFields,
    fuelLoads: replacement,
  })
  assert.deepStrictEqual(replaced, expectedReplaced)
  assert.deepStrictEqual(await getTripById(testDatabase.database, FIXTURE.id), expectedReplaced)

  const preserved = await updateTrip(testDatabase.database, FIXTURE.id, {
    ...updatedFields,
    notes: 'Sin tocar cargas',
  })
  assert.deepStrictEqual(preserved, {
    ...expectedReplaced,
    notes: 'Sin tocar cargas',
  })
  assert.deepStrictEqual(await getTripById(testDatabase.database, FIXTURE.id), {
    ...expectedReplaced,
    notes: 'Sin tocar cargas',
  })

  const cleared = await updateTrip(testDatabase.database, FIXTURE.id, {
    ...updatedFields,
    fuelLoads: [],
  })
  assert.deepStrictEqual(cleared, { ...expectedReplaced, fuelLoads: [] })
  assert.deepStrictEqual(await getTripById(testDatabase.database, FIXTURE.id), {
    ...expectedReplaced,
    fuelLoads: [],
  })
  assert.deepStrictEqual(await listTrips(testDatabase.database), [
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

  const saved = await saveTrip(testDatabase.database, { ...FIXTURE, advances })
  assert.deepStrictEqual(saved, expectedSaved)
  assert.deepStrictEqual(await getTripById(testDatabase.database, FIXTURE.id), expectedSaved)
  assert.deepStrictEqual(await listTrips(testDatabase.database), [expectedSaved])

  const replacement = [
    { id: 'abono-c', date: '2026-03-16', concept: 'Peaje corregido', amount: 50000 },
    { id: 'abono-d', date: '', concept: 'Estacionamiento', amount: null },
  ]
  const updatedFields = {
    updatedAt: '2026-03-15T12:00:00.000Z',
    date: '2026-03-15',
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
    finished: false,
    fuelLoads: [],
    advances: replacement,
  }

  const replaced = await updateTrip(testDatabase.database, FIXTURE.id, {
    ...updatedFields,
    advances: replacement,
  })
  assert.deepStrictEqual(replaced, expectedReplaced)
  assert.deepStrictEqual(await getTripById(testDatabase.database, FIXTURE.id), expectedReplaced)

  const preserved = await updateTrip(testDatabase.database, FIXTURE.id, {
    ...updatedFields,
    notes: 'Sin tocar abonos',
  })
  assert.deepStrictEqual(preserved, {
    ...expectedReplaced,
    notes: 'Sin tocar abonos',
  })
  assert.deepStrictEqual(await getTripById(testDatabase.database, FIXTURE.id), {
    ...expectedReplaced,
    notes: 'Sin tocar abonos',
  })

  const cleared = await updateTrip(testDatabase.database, FIXTURE.id, {
    ...updatedFields,
    advances: [],
  })
  assert.deepStrictEqual(cleared, { ...expectedReplaced, advances: [] })
  assert.deepStrictEqual(await getTripById(testDatabase.database, FIXTURE.id), {
    ...expectedReplaced,
    advances: [],
  })
  assert.deepStrictEqual(await listTrips(testDatabase.database), [
    { ...expectedReplaced, advances: [] },
  ])
})

test('updateTrip permite reemplazar solo cargas o abonos sin campos del núcleo', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  await saveTrip(testDatabase.database, FIXTURE)
  const before = await getTripById(testDatabase.database, FIXTURE.id)
  assert.ok(before !== null)

  const loads = [{ id: 'carga-solo', odometer: 100, liters: 10, amount: 1000 }]
  const childOnly = { fuelLoads: loads } as unknown as Parameters<typeof updateTrip>[2]
  const updated = await updateTrip(testDatabase.database, FIXTURE.id, childOnly)
  assert.deepStrictEqual(updated, { ...before, fuelLoads: loads })

  const missing = await updateTrip(testDatabase.database, 'flete-inexistente', childOnly)
  assert.equal(missing, null)
})

test('el repositorio no crea cargas ni abonos al actualizar un flete inexistente', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const missing = await updateTrip(testDatabase.database, 'flete-inexistente', {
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
  assert.deepStrictEqual(await listTrips(testDatabase.database), [])
})

test('el repositorio crea fletes con finished false por defecto y termina o reabre de forma idempotente', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const { finished: _finished, ...withoutFinished } = FIXTURE
  const saved = await saveTrip(testDatabase.database, withoutFinished)
  assert.equal(saved.finished, false)
  assert.deepStrictEqual(saved, FIXTURE)

  const finishedTrip: TripRecord = { ...FIXTURE, finished: true }
  assert.deepStrictEqual(await setTripFinished(testDatabase.database, FIXTURE.id, true), finishedTrip)
  assert.deepStrictEqual(await setTripFinished(testDatabase.database, FIXTURE.id, true), finishedTrip)
  assert.deepStrictEqual(await getTripById(testDatabase.database, FIXTURE.id), finishedTrip)
  assert.deepStrictEqual(await listTrips(testDatabase.database), [finishedTrip])

  assert.deepStrictEqual(await setTripFinished(testDatabase.database, FIXTURE.id, false), FIXTURE)
  assert.deepStrictEqual(await setTripFinished(testDatabase.database, FIXTURE.id, false), FIXTURE)
  assert.deepStrictEqual(await getTripById(testDatabase.database, FIXTURE.id), FIXTURE)
  assert.equal(await setTripFinished(testDatabase.database, 'flete-inexistente', true), null)
})

test('updateTrip rechaza un flete terminado, no cambia finished y conserva los datos', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const { id: _id, finished: _finished, fuelLoads: _loads, advances: _advances, ...core } = FIXTURE
  const saved = await saveTrip(testDatabase.database, FIXTURE)
  assert.equal(saved.finished, false)

  const attemptedChange = await updateTrip(testDatabase.database, FIXTURE.id, {
    ...core,
    finished: true,
  } as unknown as Parameters<typeof updateTrip>[2])
  assert.deepStrictEqual(attemptedChange, FIXTURE)

  await setTripFinished(testDatabase.database, FIXTURE.id, true)
  const finishedTrip: TripRecord = { ...FIXTURE, finished: true }

  await assert.rejects(
    updateTrip(testDatabase.database, FIXTURE.id, {
      ...core,
      notes: 'No debe guardarse',
    }),
    (error: unknown) =>
      error instanceof TripFinishedError && error.message === 'Trip is finished',
  )

  assert.deepStrictEqual(await getTripById(testDatabase.database, FIXTURE.id), finishedTrip)
  assert.deepStrictEqual(await listTrips(testDatabase.database), [finishedTrip])

  await setTripFinished(testDatabase.database, FIXTURE.id, false)
  const reopened = await updateTrip(testDatabase.database, FIXTURE.id, {
    ...core,
    notes: 'Reabierto y editado',
  })
  assert.deepStrictEqual(reopened, { ...FIXTURE, notes: 'Reabierto y editado' })
})
