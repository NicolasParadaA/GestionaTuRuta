import assert from 'node:assert/strict'
import test from 'node:test'
import {
  listTrips,
  saveTrip,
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
  departure: '08:15',
  arrival: '13:40',
  notes: 'Descarga en playa 3',
}

test('el repositorio PostgreSQL guarda y lista un flete', async (t) => {
  const testDatabase = await createTestDatabase('test_fletes')

  t.after(async () => {
    await testDatabase.drop()
  })

  const saved = await saveTrip(testDatabase.database, FIXTURE)
  assert.deepStrictEqual(saved, FIXTURE)

  const listed = await listTrips(testDatabase.database)
  assert.deepStrictEqual(listed, [FIXTURE])
})
