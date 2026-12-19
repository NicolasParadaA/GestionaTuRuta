import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ExpenseTripConflictError,
  listExpenses,
  replaceAllExpenses,
  replaceForTripExpenses,
  type ExpenseRecord,
} from '../../src/features/fletes/expenseRepository.js'
import { createTestDatabase } from '../support/testDatabase.js'

const GENERAL: ExpenseRecord = {
  id: 'gasto-general-1',
  tripId: null,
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
  category: 'fuel',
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

test('el repositorio lista gastos vacío y guarda la lista completa en orden', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  assert.deepStrictEqual(await listExpenses(testDatabase.database), [])

  const expenses = [TRIP_A_1, GENERAL, TRIP_B_1]
  const saved = await replaceAllExpenses(testDatabase.database, expenses)
  assert.deepStrictEqual(saved, expenses)
  assert.deepStrictEqual(await listExpenses(testDatabase.database), expenses)
})

test('replaceAll conserva el orden, reemplaza por id, agrega al final y quita removed', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  const initial = [GENERAL, TRIP_A_1, TRIP_A_2, TRIP_B_1]
  await replaceAllExpenses(testDatabase.database, initial)

  const updatedTripA1: ExpenseRecord = {
    ...TRIP_A_1,
    concept: 'Peaje corregido',
    amount: 1800,
  }
  const newGeneral: ExpenseRecord = {
    id: 'gasto-general-2',
    tripId: null,
    date: '2026-03-16',
    concept: 'Lavado',
    amount: null,
    category: 'other',
    needsReview: true,
  }

  const merged = await replaceAllExpenses(
    testDatabase.database,
    [updatedTripA1, newGeneral],
    [TRIP_A_2.id],
  )

  const expected = [GENERAL, updatedTripA1, TRIP_B_1, newGeneral]
  assert.deepStrictEqual(merged, expected)
  assert.deepStrictEqual(await listExpenses(testDatabase.database), expected)
})

test('replaceForTrip solo reemplaza los gastos del flete indicado y conserva el orden de los demás', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  const initial = [GENERAL, TRIP_A_1, TRIP_B_1, TRIP_A_2]
  await replaceAllExpenses(testDatabase.database, initial)

  const forceWrongTrip: ExpenseRecord = {
    ...TRIP_A_1,
    tripId: 'otro-flete',
    concept: 'Peaje actualizado',
  }
  const newTripA: ExpenseRecord = {
    id: 'gasto-a-3',
    tripId: null,
    date: '2026-03-17',
    concept: 'Combustible',
    amount: 50000,
    category: 'fuel',
    needsReview: false,
  }

  const result = await replaceForTripExpenses(testDatabase.database, 'flete-a', [
    forceWrongTrip,
    newTripA,
  ])

  const expected = [
    GENERAL,
    TRIP_B_1,
    { ...forceWrongTrip, tripId: 'flete-a' },
    { ...newTripA, tripId: 'flete-a' },
  ]
  assert.deepStrictEqual(result, expected)
  assert.deepStrictEqual(await listExpenses(testDatabase.database), expected)
})

test('replaceForTrip rechaza un id de otro flete y conserva los gastos intactos', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  await replaceAllExpenses(testDatabase.database, [GENERAL, TRIP_A_1, TRIP_B_1])

  const conflicting: ExpenseRecord = {
    ...TRIP_B_1,
    tripId: 'flete-a',
    concept: 'Intento de mover',
  }

  await assert.rejects(
    replaceForTripExpenses(testDatabase.database, 'flete-a', [conflicting]),
    (error: unknown) =>
      error instanceof ExpenseTripConflictError && error.expenseId === TRIP_B_1.id,
  )

  const expected = [GENERAL, TRIP_A_1, TRIP_B_1]
  assert.deepStrictEqual(await listExpenses(testDatabase.database), expected)
})

test('replaceForTrip con lista vacía borra solo los gastos de ese flete', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  await replaceAllExpenses(testDatabase.database, [GENERAL, TRIP_A_1, TRIP_B_1])

  const result = await replaceForTripExpenses(testDatabase.database, 'flete-a', [])
  assert.deepStrictEqual(result, [GENERAL, TRIP_B_1])
  assert.deepStrictEqual(await listExpenses(testDatabase.database), [GENERAL, TRIP_B_1])
})
