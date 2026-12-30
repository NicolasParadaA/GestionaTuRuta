import assert from 'node:assert/strict'
import test from 'node:test'
import { ExpenseTripConflictError, TripFinishedError, TripNotFoundError } from '../../src/features/fletes/domainErrors.js'
import {
  listExpenses,
  replaceAllExpenses,
  replaceForTripExpenses,
  type ExpenseRecord,
} from '../../src/features/fletes/expenseRepository.js'
import {
  saveTrip,
  setTripFinished,
} from '../../src/features/fletes/tripRepository.js'
import { trashTrip } from '../../src/features/fletes/tripTrashRepository.js'
import { expenses } from '../../src/features/fletes/expenseSchema.js'
import { TEST_AUTH_USER_ID } from '../support/auth.js'
import { createTestDatabase } from '../support/testDatabase.js'

const OWNER = TEST_AUTH_USER_ID

async function seedTrip(
  database: Parameters<typeof saveTrip>[0],
  id: string,
  finished: boolean,
): Promise<void> {
  await saveTrip(database, OWNER, {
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
  })

  if (finished) await setTripFinished(database, OWNER, id, true)
}

function isTripFinishedError(error: unknown): boolean {
  return error instanceof TripFinishedError && error.message === 'Trip is finished'
}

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

test('listExpenses conserva fuel legado y su concept sin exponerlo como categoría nueva', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  await seedTrip(testDatabase.database, 'flete-a', false)
  await testDatabase.database.insert(expenses).values({
    id: 'gasto-fuel-legado',
    tripId: 'flete-a',
    position: 0,
    date: '2026-03-14',
    concept: 'Petroleo',
    amount: 587103,
    category: 'fuel',
    needsReview: false,
    userId: OWNER,
  })

  assert.deepStrictEqual(await listExpenses(testDatabase.database, OWNER), [
    {
      id: 'gasto-fuel-legado',
      tripId: 'flete-a',
      date: '2026-03-14',
      concept: 'Petroleo',
      amount: 587103,
      category: 'fuel',
      needsReview: false,
    },
  ])
})

test('el repositorio lista gastos vacío y guarda la lista completa en orden', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  await seedTrip(testDatabase.database, 'flete-a', false)
  await seedTrip(testDatabase.database, 'flete-b', false)

  assert.deepStrictEqual(await listExpenses(testDatabase.database, OWNER), [])

  const storedExpenses = [TRIP_A_1, GENERAL, TRIP_B_1]
  const saved = await replaceAllExpenses(testDatabase.database, OWNER, storedExpenses)
  assert.deepStrictEqual(saved, storedExpenses)
  assert.deepStrictEqual(await listExpenses(testDatabase.database, OWNER), storedExpenses)
})

test('replaceAll conserva el orden, reemplaza por id, agrega al final y quita removed', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  await seedTrip(testDatabase.database, 'flete-a', false)
  await seedTrip(testDatabase.database, 'flete-b', false)
  const initial = [GENERAL, TRIP_A_1, TRIP_A_2, TRIP_B_1]
  await replaceAllExpenses(testDatabase.database, OWNER, initial)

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

  const merged = await replaceAllExpenses(
    testDatabase.database,
    OWNER,
    [updatedTripA1, newGeneral],
    [TRIP_A_2.id],
  )

  const expected = [GENERAL, updatedTripA1, TRIP_B_1, newGeneral]
  assert.deepStrictEqual(merged, expected)
  assert.deepStrictEqual(await listExpenses(testDatabase.database, OWNER), expected)
})

test('replaceAll y replaceForTrip aceptan el catálogo vigente y conservan el concept legado omitido', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  await seedTrip(testDatabase.database, 'flete-a', false)
  await seedTrip(testDatabase.database, 'flete-b', false)
  await replaceAllExpenses(testDatabase.database, OWNER, [TRIP_A_1, GENERAL])

  const { concept: _legacyConcept, ...partsWithoutConcept } = TRIP_A_1
  const newFoodWithoutConcept = {
    id: 'gasto-comida',
    tripId: 'flete-b',
    date: '2026-03-16',
    amount: 4500,
    category: 'food' as const,
    needsReview: false,
  }

  const updated = await replaceAllExpenses(testDatabase.database, OWNER, [
    { ...partsWithoutConcept, category: 'parts', amount: 2100 },
    newFoodWithoutConcept,
  ])
  assert.deepStrictEqual(updated, [
    {
      ...partsWithoutConcept,
      concept: TRIP_A_1.concept,
      category: 'parts',
      amount: 2100,
    },
    GENERAL,
    { ...newFoodWithoutConcept, concept: '' },
  ])

  const tripUpdated = await replaceForTripExpenses(testDatabase.database, OWNER, 'flete-a', [
    { ...partsWithoutConcept, category: 'food', amount: 2200 },
  ])
  assert.deepStrictEqual(tripUpdated, [
    GENERAL,
    { ...newFoodWithoutConcept, concept: '' },
    {
      ...partsWithoutConcept,
      concept: TRIP_A_1.concept,
      category: 'food',
      amount: 2200,
    },
  ])
})

test('replaceForTrip solo reemplaza los gastos del flete indicado y conserva el orden de los demás', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  await seedTrip(testDatabase.database, 'flete-a', false)
  await seedTrip(testDatabase.database, 'flete-b', false)
  const initial = [GENERAL, TRIP_A_1, TRIP_B_1, TRIP_A_2]
  await replaceAllExpenses(testDatabase.database, OWNER, initial)

  const forceWrongTrip: ExpenseRecord = {
    ...TRIP_A_1,
    tripId: 'otro-flete',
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

  const result = await replaceForTripExpenses(testDatabase.database, OWNER, 'flete-a', [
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
  assert.deepStrictEqual(await listExpenses(testDatabase.database, OWNER), expected)
})

test('replaceForTrip rechaza un id de otro flete y conserva los gastos intactos', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  await seedTrip(testDatabase.database, 'flete-a', false)
  await seedTrip(testDatabase.database, 'flete-b', false)
  await replaceAllExpenses(testDatabase.database, OWNER, [GENERAL, TRIP_A_1, TRIP_B_1])

  const conflicting: ExpenseRecord = {
    ...TRIP_B_1,
    tripId: 'flete-a',
    concept: 'Intento de mover',
  }

  await assert.rejects(
    replaceForTripExpenses(testDatabase.database, OWNER, 'flete-a', [conflicting]),
    (error: unknown) =>
      error instanceof ExpenseTripConflictError && error.expenseId === TRIP_B_1.id,
  )

  const expected = [GENERAL, TRIP_A_1, TRIP_B_1]
  assert.deepStrictEqual(await listExpenses(testDatabase.database, OWNER), expected)
})

test('replaceForTrip con lista vacía borra solo los gastos de ese flete', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  await seedTrip(testDatabase.database, 'flete-a', false)
  await seedTrip(testDatabase.database, 'flete-b', false)
  await replaceAllExpenses(testDatabase.database, OWNER, [GENERAL, TRIP_A_1, TRIP_B_1])

  const result = await replaceForTripExpenses(testDatabase.database, OWNER, 'flete-a', [])
  assert.deepStrictEqual(result, [GENERAL, TRIP_B_1])
  assert.deepStrictEqual(await listExpenses(testDatabase.database, OWNER), [GENERAL, TRIP_B_1])
})

test('replaceForTrip rechaza un flete inexistente con TripNotFoundError sin modificar gastos', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  await seedTrip(testDatabase.database, 'flete-a', false)
  await seedTrip(testDatabase.database, 'flete-b', false)
  await replaceAllExpenses(testDatabase.database, OWNER, [GENERAL, TRIP_A_1, TRIP_B_1])

  await assert.rejects(
    replaceForTripExpenses(testDatabase.database, OWNER, 'flete-inexistente', [
      { ...TRIP_A_1, concept: 'Huerfano' },
    ]),
    (error: unknown) => error instanceof TripNotFoundError && error.message === 'Trip not found',
  )
  await assert.rejects(
    replaceForTripExpenses(testDatabase.database, OWNER, 'flete-inexistente', []),
    (error: unknown) => error instanceof TripNotFoundError && error.message === 'Trip not found',
  )
  assert.deepStrictEqual(await listExpenses(testDatabase.database, OWNER), [
    GENERAL,
    TRIP_A_1,
    TRIP_B_1,
  ])
})

test('replaceForTrip rechaza un flete terminado y reabrir restaura la edición', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  await seedTrip(testDatabase.database, 'flete-a', false)
  await seedTrip(testDatabase.database, 'flete-b', false)
  await replaceAllExpenses(testDatabase.database, OWNER, [GENERAL, TRIP_A_1, TRIP_B_1])
  await setTripFinished(testDatabase.database, OWNER, 'flete-a', true)

  await assert.rejects(
    replaceForTripExpenses(testDatabase.database, OWNER, 'flete-a', [
      { ...TRIP_A_1, concept: 'Bloqueado' },
    ]),
    isTripFinishedError,
  )
  await assert.rejects(
    replaceForTripExpenses(testDatabase.database, OWNER, 'flete-a', []),
    isTripFinishedError,
  )
  assert.deepStrictEqual(await listExpenses(testDatabase.database, OWNER), [
    GENERAL,
    TRIP_A_1,
    TRIP_B_1,
  ])

  await setTripFinished(testDatabase.database, OWNER, 'flete-a', false)
  const reopened = await replaceForTripExpenses(testDatabase.database, OWNER, 'flete-a', [
    { ...TRIP_A_1, concept: 'Reabierto' },
    TRIP_A_2,
  ])
  const expected = [GENERAL, TRIP_B_1, { ...TRIP_A_1, concept: 'Reabierto' }, TRIP_A_2]
  assert.deepStrictEqual(reopened, expected)
  assert.deepStrictEqual(await listExpenses(testDatabase.database, OWNER), expected)
})

test('replaceAll rechaza gastos que tocan un flete terminado y reabrir habilita editar o quitar', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  await seedTrip(testDatabase.database, 'flete-a', false)
  await seedTrip(testDatabase.database, 'flete-b', false)
  await replaceAllExpenses(testDatabase.database, OWNER, [GENERAL, TRIP_A_1, TRIP_B_1])
  await setTripFinished(testDatabase.database, OWNER, 'flete-a', true)

  const newFinishedTripExpense: ExpenseRecord = {
    ...GENERAL,
    id: 'gasto-a-nuevo',
    tripId: 'flete-a',
    concept: 'Nuevo en terminado',
  }
  const movedFromFinished: ExpenseRecord = {
    ...TRIP_A_1,
    tripId: 'flete-b',
    concept: 'Mover desde terminado',
  }
  const movedToFinished: ExpenseRecord = {
    ...TRIP_B_1,
    tripId: 'flete-a',
    concept: 'Mover hacia terminado',
  }
  const assignedGeneralToFinished: ExpenseRecord = {
    ...GENERAL,
    tripId: 'flete-a',
    concept: 'Asignar a terminado',
  }

  const blockedCases = [
    { incoming: [newFinishedTripExpense], removed: [] },
    { incoming: [{ ...TRIP_A_1, concept: 'Actualizar terminado' }], removed: [] },
    { incoming: [], removed: [TRIP_A_1.id] },
    { incoming: [movedFromFinished], removed: [] },
    { incoming: [movedToFinished], removed: [] },
    { incoming: [assignedGeneralToFinished], removed: [] },
  ]

  for (const blocked of blockedCases) {
    await assert.rejects(
      replaceAllExpenses(testDatabase.database, OWNER, blocked.incoming, blocked.removed),
      isTripFinishedError,
    )
  }

  assert.deepStrictEqual(await listExpenses(testDatabase.database, OWNER), [
    GENERAL,
    TRIP_A_1,
    TRIP_B_1,
  ])

  const updatedGeneral: ExpenseRecord = { ...GENERAL, concept: 'Almuerzo editado' }
  const updatedTripB: ExpenseRecord = { ...TRIP_B_1, concept: 'Estacionamiento editado' }
  const newTripB: ExpenseRecord = {
    ...TRIP_A_2,
    id: 'gasto-b-nuevo',
    tripId: 'flete-b',
    concept: 'Nuevo en flete abierto',
  }
  const allowed = await replaceAllExpenses(testDatabase.database, OWNER, [
    updatedGeneral,
    updatedTripB,
    newTripB,
  ])
  assert.deepStrictEqual(allowed, [updatedGeneral, TRIP_A_1, updatedTripB, newTripB])
  assert.deepStrictEqual(await listExpenses(testDatabase.database, OWNER), allowed)

  await setTripFinished(testDatabase.database, OWNER, 'flete-a', false)
  const reopened = await replaceAllExpenses(
    testDatabase.database,
    OWNER,
    [{ ...TRIP_A_1, concept: 'Reabierto' }],
    [newTripB.id],
  )
  assert.deepStrictEqual(reopened, [
    updatedGeneral,
    { ...TRIP_A_1, concept: 'Reabierto' },
    updatedTripB,
  ])
  assert.deepStrictEqual(await listExpenses(testDatabase.database, OWNER), reopened)
})

test('replaceAll rechaza tripIds inactivos en la lista resultante sin modificar gastos', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  const database = testDatabase.database
  await seedTrip(database, 'flete-a', false)
  await seedTrip(database, 'flete-b', false)
  await replaceAllExpenses(database, OWNER, [GENERAL, TRIP_A_1])
  await trashTrip(database, OWNER, 'flete-a', '2026-03-15T10:00:00.000Z')

  for (const incoming of [
    { ...TRIP_A_2, id: 'gasto-a-nuevo', tripId: 'flete-a' },
    { ...TRIP_A_2, id: 'gasto-huerfano', tripId: 'flete-inexistente' },
  ]) {
    await assert.rejects(
      replaceAllExpenses(database, OWNER, [GENERAL, incoming]),
      (error: unknown) => error instanceof TripNotFoundError && error.message === 'Trip not found',
    )
    assert.deepStrictEqual(await listExpenses(database, OWNER), [GENERAL])
  }

  const legacy: ExpenseRecord = {
    ...TRIP_A_2,
    id: 'gasto-legacy',
    tripId: 'flete-ausente',
  }
  await database.insert(expenses).values({
    ...legacy,
    userId: OWNER,
    position: 2,
    deletedAt: null,
  })
  assert.deepStrictEqual(
    (await listExpenses(database, OWNER)).map((expense) => expense.id),
    [GENERAL.id, legacy.id],
  )

  await assert.rejects(
    replaceAllExpenses(database, OWNER, []),
    (error: unknown) => error instanceof TripNotFoundError && error.message === 'Trip not found',
  )
  assert.deepStrictEqual(await replaceAllExpenses(database, OWNER, [], [legacy.id]), [GENERAL])
  assert.deepStrictEqual(await listExpenses(database, OWNER), [GENERAL])
})

test('replaceAll rechaza un id de gasto oculto en papelera sin modificar filas', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  const database = testDatabase.database
  await seedTrip(database, 'flete-a', false)
  await seedTrip(database, 'flete-b', false)
  await replaceAllExpenses(database, OWNER, [GENERAL, TRIP_A_1])
  await trashTrip(database, OWNER, 'flete-a', '2026-03-15T10:00:00.000Z')

  await assert.rejects(
    replaceAllExpenses(database, OWNER, [
      { ...TRIP_A_1, tripId: 'flete-b', concept: 'Intento de mover' },
    ]),
    (error: unknown) =>
      error instanceof ExpenseTripConflictError && error.expenseId === TRIP_A_1.id,
  )

  assert.deepStrictEqual(await listExpenses(database, OWNER), [GENERAL])
  const storedRows = await database.select().from(expenses)
  assert.deepStrictEqual(
    storedRows.map((row) => ({ id: row.id, concept: row.concept, deletedAt: row.deletedAt })),
    [
      { id: GENERAL.id, concept: GENERAL.concept, deletedAt: null },
      { id: TRIP_A_1.id, concept: TRIP_A_1.concept, deletedAt: '2026-03-15T10:00:00.000Z' },
    ],
  )
})

test('listExpenses ordena por position y desempata por id de forma estable', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  const database = testDatabase.database
  await database.insert(expenses).values([
    {
      ...TRIP_A_1,
      userId: OWNER,
      id: 'gasto-b',
      position: 1,
      deletedAt: null,
    },
    {
      ...TRIP_A_1,
      userId: OWNER,
      id: 'gasto-a',
      position: 1,
      deletedAt: null,
    },
  ])

  for (let attempt = 0; attempt < 3; attempt += 1) {
    assert.deepStrictEqual(
      (await listExpenses(database, OWNER)).map((expense) => expense.id),
      ['gasto-a', 'gasto-b'],
    )
  }
})


test('listExpenses conserva legibles las filas históricas other con concept vacío sin reescribirlas', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  await seedTrip(testDatabase.database, 'flete-a', false)
  await testDatabase.database.insert(expenses).values({
    id: 'gasto-other-historico',
    tripId: 'flete-a',
    position: 0,
    date: '2026-03-14',
    concept: '',
    amount: 500,
    category: 'other',
    needsReview: false,
    userId: OWNER,
  })

  assert.deepStrictEqual(await listExpenses(testDatabase.database, OWNER), [
    {
      id: 'gasto-other-historico',
      tripId: 'flete-a',
      date: '2026-03-14',
      concept: '',
      amount: 500,
      category: 'other',
      needsReview: false,
    },
  ])
  const stored = await testDatabase.database.select().from(expenses)
  assert.equal(stored[0]?.concept, '')
})

test('replaceAll y replaceForTrip aceptan fares y guardan el concept recortado', async (t) => {
  const testDatabase = await createTestDatabase('test_gastos')

  t.after(async () => {
    await testDatabase.drop()
  })

  await seedTrip(testDatabase.database, 'flete-a', false)
  await seedTrip(testDatabase.database, 'flete-b', false)

  const otherTrip = {
    ...GENERAL,
    id: 'gasto-otro-trim',
    concept: '  Almuerzo  ',
    category: 'other' as const,
  }
  const faresExpense = {
    ...TRIP_B_1,
    id: 'gasto-pasajes',
    concept: '  Pasajes  ',
    category: 'fares' as const,
  }
  const saved = await replaceAllExpenses(testDatabase.database, OWNER, [otherTrip, faresExpense])
  assert.deepStrictEqual(saved, [
    { ...otherTrip, concept: 'Almuerzo' },
    { ...faresExpense, concept: 'Pasajes' },
  ])

  const tripResult = await replaceForTripExpenses(testDatabase.database, OWNER, 'flete-a', [
    { ...TRIP_A_1, id: 'gasto-pasaje-flete', category: 'fares', concept: '  Peaje  ' },
  ])
  assert.deepStrictEqual(tripResult, [
    { ...otherTrip, concept: 'Almuerzo' },
    { ...faresExpense, concept: 'Pasajes' },
    {
      ...TRIP_A_1,
      id: 'gasto-pasaje-flete',
      category: 'fares',
      concept: 'Peaje',
    },
  ])
})
