import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { eq } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { createApp } from '../../src/app.js'
import { authUsers } from '../../src/features/auth/schema.js'
import { expenses } from '../../src/features/fletes/expenseSchema.js'
import { advances, fuelLoads, trips } from '../../src/features/fletes/tripSchema.js'
import {
  assignLegacyFleet,
  LEGACY_FLEET_OWNER_ID,
  LegacyFleetAssignmentError,
} from '../../src/features/users/index.js'
import { readLegacyFleetEmail } from '../../src/scripts/assignLegacyFleet.js'
import {
  loginTestUser,
  seedTestUser,
  TEST_AUTH_BASE_URL,
  TEST_AUTH_SESSION_SECRET,
} from '../support/auth.js'
import { createTestDatabase } from '../support/testDatabase.js'
import { startTestServer } from '../support/testServer.js'

const ADMIN_ID = 'test-legacy-admin'
const ADMIN_NAME = 'Administrador'
const ADMIN_EMAIL = 'legacy-admin@example.test'
const ADMIN_PASSWORD = 'clave-admin-legacy-123'

const FAMILY_ID = 'test-legacy-family'
const FAMILY_NAME = 'Familiar'
const FAMILY_EMAIL = 'familia@example.test'
const FAMILY_PASSWORD = 'clave-familia-123'

const OTHER_ID = 'test-legacy-other'
const OTHER_NAME = 'Otro'
const OTHER_EMAIL = 'otro@example.test'
const OTHER_PASSWORD = 'clave-otro-123'

const LEGACY_TRIP_IDS = ['legacy-fleet-trip-1', 'legacy-fleet-trip-2']
const LEGACY_EXPENSE_IDS = ['legacy-fleet-expense-1', 'legacy-fleet-expense-2']
const OTHER_TRIP_ID = 'other-user-trip'
const OTHER_EXPENSE_ID = 'other-user-expense'

const TRIP_NOT_FOUND = { error: { message: 'Trip not found' } }

function testEnv(): NodeJS.ProcessEnv {
  return {
    AUTH_SESSION_SECRET: TEST_AUTH_SESSION_SECRET,
    AUTH_BASE_URL: TEST_AUTH_BASE_URL,
    NODE_ENV: 'test',
  }
}

async function seedPendingLegacyFleet(database: PostgresJsDatabase): Promise<void> {
  const now = new Date('2026-01-01T00:00:00.000Z')
  await database.insert(authUsers).values({
    id: LEGACY_FLEET_OWNER_ID,
    name: 'Datos anteriores',
    email: 'legacy-fleet-owner@legacy.invalid',
    emailVerified: true,
    role: 'user',
    banned: true,
    banReason: 'Pending explicit fleet assignment',
    createdAt: now,
    updatedAt: now,
  })
  await database.insert(trips).values([
    {
      id: LEGACY_TRIP_IDS[0] as string,
      updatedAt: '2026-02-01T10:00:00.000Z',
      date: '2026-02-01',
      guide: 'GR-LEGACY-1',
      origin: 'Rosario',
      destination: 'Cordoba',
      product: 'Soja',
      weight: 1000,
      startOdometer: 100,
      endOdometer: 200,
      departure: '08:00',
      arrival: '12:00',
      notes: 'Flete legacy 1',
      finished: false,
      deletedAt: null,
      userId: LEGACY_FLEET_OWNER_ID,
    },
    {
      id: LEGACY_TRIP_IDS[1] as string,
      updatedAt: '2026-02-02T10:00:00.000Z',
      date: '2026-02-02',
      guide: 'GR-LEGACY-2',
      origin: 'Cordoba',
      destination: 'Mendoza',
      product: 'Maiz',
      weight: 1200,
      startOdometer: 200,
      endOdometer: 350,
      departure: '09:00',
      arrival: '14:00',
      notes: 'Flete legacy 2',
      finished: false,
      deletedAt: null,
      userId: LEGACY_FLEET_OWNER_ID,
    },
  ])
  await database.insert(expenses).values([
    {
      id: LEGACY_EXPENSE_IDS[0] as string,
      tripId: LEGACY_TRIP_IDS[0] as string,
      position: 0,
      date: '2026-02-01',
      concept: 'Gasto legacy 1',
      amount: 15000,
      category: 'other',
      needsReview: false,
      deletedAt: null,
      userId: LEGACY_FLEET_OWNER_ID,
    },
    {
      id: LEGACY_EXPENSE_IDS[1] as string,
      tripId: LEGACY_TRIP_IDS[1] as string,
      position: 1,
      date: '2026-02-02',
      concept: 'Gasto legacy 2',
      amount: 25000,
      category: 'other',
      needsReview: false,
      deletedAt: null,
      userId: LEGACY_FLEET_OWNER_ID,
    },
  ])
  await database.insert(fuelLoads).values([
    {
      tripId: LEGACY_TRIP_IDS[0] as string,
      id: 'legacy-fuel-1',
      position: 0,
      odometer: 150,
      liters: 40,
      amount: 50000,
    },
    {
      tripId: LEGACY_TRIP_IDS[1] as string,
      id: 'legacy-fuel-2',
      position: 0,
      odometer: 300,
      liters: 35,
      amount: 45000,
    },
  ])
  await database.insert(advances).values([
    {
      tripId: LEGACY_TRIP_IDS[0] as string,
      id: 'legacy-advance-1',
      position: 0,
      date: '2026-02-01',
      concept: 'Anticipo',
      amount: 20000,
    },
    {
      tripId: LEGACY_TRIP_IDS[1] as string,
      id: 'legacy-advance-2',
      position: 0,
      date: '2026-02-02',
      concept: 'Peaje',
      amount: 5000,
    },
  ])
}

async function seedOtherUserFleet(
  database: PostgresJsDatabase,
  ownerId: string,
): Promise<void> {
  await database.insert(trips).values({
    id: OTHER_TRIP_ID,
    updatedAt: '2026-03-01T10:00:00.000Z',
    date: '2026-03-01',
    guide: 'GR-OTHER',
    origin: 'Rosario',
    destination: 'Santa Fe',
    product: 'Trigo',
    weight: 900,
    startOdometer: 10,
    endOdometer: 90,
    departure: '07:00',
    arrival: '09:30',
    notes: 'Flete de otro usuario',
    finished: false,
    deletedAt: null,
    userId: ownerId,
  })
  await database.insert(expenses).values({
    id: OTHER_EXPENSE_ID,
    tripId: OTHER_TRIP_ID,
    position: 0,
    date: '2026-03-01',
    concept: 'Gasto de otro usuario',
    amount: 8000,
    category: 'other',
    needsReview: false,
    deletedAt: null,
    userId: ownerId,
  })
}

async function assertLegacyRowsOwnedBy(
  database: PostgresJsDatabase,
  ownerId: string,
): Promise<void> {
  const tripRows = await database.select().from(trips)
  const legacyTrips = tripRows
    .filter((row) => LEGACY_TRIP_IDS.includes(row.id))
    .sort((a, b) => a.id.localeCompare(b.id))
  assert.deepStrictEqual(
    legacyTrips.map((row) => ({ id: row.id, userId: row.userId })),
    LEGACY_TRIP_IDS.map((id) => ({ id, userId: ownerId })),
  )

  const expenseRows = await database.select().from(expenses)
  const legacyExpenses = expenseRows
    .filter((row) => LEGACY_EXPENSE_IDS.includes(row.id))
    .sort((a, b) => a.id.localeCompare(b.id))
  assert.deepStrictEqual(
    legacyExpenses.map((row) => ({ id: row.id, userId: row.userId })),
    LEGACY_EXPENSE_IDS.map((id) => ({ id, userId: ownerId })),
  )

  const fuelRows = await database.select().from(fuelLoads)
  assert.deepStrictEqual(
    fuelRows.map((row) => row.tripId).sort(),
    [...LEGACY_TRIP_IDS].sort(),
  )
  const advanceRows = await database.select().from(advances)
  assert.deepStrictEqual(
    advanceRows.map((row) => row.tripId).sort(),
    [...LEGACY_TRIP_IDS].sort(),
  )
}

function isLegacyError(message: string): (error: unknown) => boolean {
  return (error: unknown) => {
    assert.ok(error instanceof LegacyFleetAssignmentError)
    assert.equal(error.message, message)
    return true
  }
}

test('crear un administrador no transfiere la flota legacy ni elimina el placeholder', async (t: TestContext) => {
  const testDatabase = await createTestDatabase('test_legacy_admin')
  t.after(async () => {
    await testDatabase.drop()
  })
  const { database } = testDatabase

  await seedPendingLegacyFleet(database)
  await seedTestUser(database, {
    id: ADMIN_ID,
    name: ADMIN_NAME,
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
    role: 'admin',
  })

  const placeholders = await database
    .select()
    .from(authUsers)
    .where(eq(authUsers.id, LEGACY_FLEET_OWNER_ID))
  assert.equal(placeholders.length, 1)
  assert.equal(placeholders[0]?.banned, true)
  assert.equal(placeholders[0]?.banReason, 'Pending explicit fleet assignment')
  await assertLegacyRowsOwnedBy(database, LEGACY_FLEET_OWNER_ID)

  const legacyTripRows = (await database.select().from(trips)).filter((row) =>
    LEGACY_TRIP_IDS.includes(row.id),
  )
  assert.equal(legacyTripRows.length, 2)
  const legacyExpenseRows = (await database.select().from(expenses)).filter((row) =>
    LEGACY_EXPENSE_IDS.includes(row.id),
  )
  assert.equal(legacyExpenseRows.length, 2)
  assert.equal((await database.select().from(fuelLoads)).length, 2)
  assert.equal((await database.select().from(advances)).length, 2)
})

test('assignLegacyFleet mueve la flota legacy a un usuario regular y el admin no la ve', async (t: TestContext) => {
  const testDatabase = await createTestDatabase('test_legacy_assign')
  let closeServer: (() => Promise<void>) | undefined
  t.after(async () => {
    if (closeServer !== undefined) await closeServer()
    await testDatabase.drop()
  })
  const { database } = testDatabase
  await seedPendingLegacyFleet(database)
  await seedTestUser(database, {
    id: ADMIN_ID,
    name: ADMIN_NAME,
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
    role: 'admin',
  })
  await seedTestUser(database, {
    id: FAMILY_ID,
    name: FAMILY_NAME,
    email: FAMILY_EMAIL,
    password: FAMILY_PASSWORD,
    role: 'user',
  })
  await seedTestUser(database, {
    id: OTHER_ID,
    name: OTHER_NAME,
    email: OTHER_EMAIL,
    password: OTHER_PASSWORD,
    role: 'user',
  })
  await seedOtherUserFleet(database, OTHER_ID)

  const result = await assignLegacyFleet(database, FAMILY_EMAIL)
  assert.deepStrictEqual(result, {
    target: { id: FAMILY_ID, email: FAMILY_EMAIL, role: 'user' },
    moved: { trips: 2, expenses: 2 },
  })

  const placeholders = await database
    .select()
    .from(authUsers)
    .where(eq(authUsers.id, LEGACY_FLEET_OWNER_ID))
  assert.deepStrictEqual(placeholders, [])

  await assertLegacyRowsOwnedBy(database, FAMILY_ID)
  const otherTrip = (await database.select().from(trips)).find(
    (row) => row.id === OTHER_TRIP_ID,
  )
  assert.equal(otherTrip?.userId, OTHER_ID)
  const otherExpense = (await database.select().from(expenses)).find(
    (row) => row.id === OTHER_EXPENSE_ID,
  )
  assert.equal(otherExpense?.userId, OTHER_ID)

  const server = await startTestServer(createApp(database, { env: testEnv() }))
  closeServer = () => server.close()

  const familyCookie = await loginTestUser(
    server.baseUrl,
    FAMILY_EMAIL,
    FAMILY_PASSWORD,
  )
  const adminCookie = await loginTestUser(server.baseUrl, ADMIN_EMAIL, ADMIN_PASSWORD)

  const familyTripsResponse = await fetch(`${server.baseUrl}/trips`, {
    headers: { Cookie: familyCookie },
  })
  assert.equal(familyTripsResponse.status, 200)
  const familyTrips = (await familyTripsResponse.json()) as Array<{
    id: string
    fuelLoads: Array<{ id: string }>
    advances: Array<{ id: string }>
  }>
  assert.deepStrictEqual(
    familyTrips.map((trip) => trip.id).sort(),
    [...LEGACY_TRIP_IDS].sort(),
  )
  const firstFamilyTrip = familyTrips.find((trip) => trip.id === LEGACY_TRIP_IDS[0])
  assert.deepStrictEqual(firstFamilyTrip?.fuelLoads.map((load) => load.id), [
    'legacy-fuel-1',
  ])
  assert.deepStrictEqual(firstFamilyTrip?.advances.map((advance) => advance.id), [
    'legacy-advance-1',
  ])

  const familyExpensesResponse = await fetch(`${server.baseUrl}/expenses`, {
    headers: { Cookie: familyCookie },
  })
  assert.equal(familyExpensesResponse.status, 200)
  const familyExpenses = (await familyExpensesResponse.json()) as Array<{ id: string }>
  assert.deepStrictEqual(
    familyExpenses.map((expense) => expense.id).sort(),
    [...LEGACY_EXPENSE_IDS].sort(),
  )

  const adminTripsResponse = await fetch(`${server.baseUrl}/trips`, {
    headers: { Cookie: adminCookie },
  })
  assert.equal(adminTripsResponse.status, 200)
  assert.deepStrictEqual(await adminTripsResponse.json(), [])

  const adminExpensesResponse = await fetch(`${server.baseUrl}/expenses`, {
    headers: { Cookie: adminCookie },
  })
  assert.equal(adminExpensesResponse.status, 200)
  assert.deepStrictEqual(await adminExpensesResponse.json(), [])

  const adminTripDetail = await fetch(
    `${server.baseUrl}/trips/${LEGACY_TRIP_IDS[0]}`,
    { headers: { Cookie: adminCookie } },
  )
  assert.equal(adminTripDetail.status, 404)
  assert.deepStrictEqual(await adminTripDetail.json(), TRIP_NOT_FOUND)
})

test('assignLegacyFleet rechaza un correo desconocido sin modificar el placeholder ni las filas', async (t: TestContext) => {
  const testDatabase = await createTestDatabase('test_legacy_unknown')
  t.after(async () => {
    await testDatabase.drop()
  })
  const { database } = testDatabase
  await seedPendingLegacyFleet(database)

  await assert.rejects(
    () => assignLegacyFleet(database, 'desconocido@example.test'),
    isLegacyError('Target user not found'),
  )

  const placeholders = await database
    .select()
    .from(authUsers)
    .where(eq(authUsers.id, LEGACY_FLEET_OWNER_ID))
  assert.equal(placeholders.length, 1)
  await assertLegacyRowsOwnedBy(database, LEGACY_FLEET_OWNER_ID)
})

test('assignLegacyFleet rechaza un correo inválido con Invalid target email sin modificar filas', async (t: TestContext) => {
  const testDatabase = await createTestDatabase('test_legacy_invalid')
  t.after(async () => {
    await testDatabase.drop()
  })
  const { database } = testDatabase
  await seedPendingLegacyFleet(database)

  await assert.rejects(
    () => assignLegacyFleet(database, 'no-es-un-correo'),
    isLegacyError('Invalid target email'),
  )

  const placeholders = await database
    .select()
    .from(authUsers)
    .where(eq(authUsers.id, LEGACY_FLEET_OWNER_ID))
  assert.equal(placeholders.length, 1)
  await assertLegacyRowsOwnedBy(database, LEGACY_FLEET_OWNER_ID)
})

test('assignLegacyFleet rechaza administradores, cuentas desactivadas y correos sin verificar sin modificar filas', async (t: TestContext) => {
  const testDatabase = await createTestDatabase('test_legacy_invalid_targets')
  t.after(async () => {
    await testDatabase.drop()
  })
  const { database } = testDatabase
  await seedPendingLegacyFleet(database)
  await seedTestUser(database, {
    id: ADMIN_ID,
    name: ADMIN_NAME,
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
    role: 'admin',
  })
  await seedTestUser(database, {
    id: 'test-legacy-unverified',
    name: 'Sin Verificar',
    email: 'sin-verificar@example.test',
    password: 'clave-sin-verificar-123',
    role: 'user',
    emailVerified: false,
  })
  await seedTestUser(database, {
    id: 'test-legacy-disabled',
    name: 'Desactivado',
    email: 'desactivado@example.test',
    password: 'clave-desactivado-123',
    role: 'user',
    banned: true,
    banReason: 'Desactivado en prueba',
  })

  const invalidTargets = [
    { email: ADMIN_EMAIL, message: 'Target user must have role user' },
    { email: 'desactivado@example.test', message: 'Target user is disabled' },
    { email: 'sin-verificar@example.test', message: 'Target user email is not verified' },
  ] as const

  for (const target of invalidTargets) {
    await assert.rejects(
      () => assignLegacyFleet(database, target.email),
      isLegacyError(target.message),
    )
    const placeholders = await database
      .select()
      .from(authUsers)
      .where(eq(authUsers.id, LEGACY_FLEET_OWNER_ID))
    assert.equal(placeholders.length, 1, target.message)
    await assertLegacyRowsOwnedBy(database, LEGACY_FLEET_OWNER_ID)
  }
})

test('una segunda asignación rechaza sin flota pendiente y deja las filas intactas', async (t: TestContext) => {
  const testDatabase = await createTestDatabase('test_legacy_second')
  t.after(async () => {
    await testDatabase.drop()
  })
  const { database } = testDatabase
  await seedPendingLegacyFleet(database)
  await seedTestUser(database, {
    id: FAMILY_ID,
    name: FAMILY_NAME,
    email: FAMILY_EMAIL,
    password: FAMILY_PASSWORD,
    role: 'user',
  })

  const first = await assignLegacyFleet(database, FAMILY_EMAIL)
  assert.deepStrictEqual(first.moved, { trips: 2, expenses: 2 })

  const tripsBefore = await database.select().from(trips)
  const expensesBefore = await database.select().from(expenses)
  const fuelBefore = await database.select().from(fuelLoads)
  const advancesBefore = await database.select().from(advances)

  await assert.rejects(
    () => assignLegacyFleet(database, FAMILY_EMAIL),
    isLegacyError('No pending legacy fleet to assign'),
  )

  assert.deepStrictEqual(await database.select().from(trips), tripsBefore)
  assert.deepStrictEqual(await database.select().from(expenses), expensesBefore)
  assert.deepStrictEqual(await database.select().from(fuelLoads), fuelBefore)
  assert.deepStrictEqual(await database.select().from(advances), advancesBefore)
  await assertLegacyRowsOwnedBy(database, FAMILY_ID)
})

test('readLegacyFleetEmail acepta --email valor y --email=valor y falla si falta la bandera', () => {
  assert.equal(
    readLegacyFleetEmail(['--email', 'familia@example.test']),
    'familia@example.test',
  )
  assert.equal(
    readLegacyFleetEmail(['--email=familia@example.test']),
    'familia@example.test',
  )
  const missingMessage =
    'Missing target email. Usage: npx tsx src/scripts/assignLegacyFleet.ts --email <email>'
  assert.throws(() => readLegacyFleetEmail([]), isLegacyError(missingMessage))
  assert.throws(() => readLegacyFleetEmail(['--email']), isLegacyError(missingMessage))
  assert.throws(() => readLegacyFleetEmail(['--email=']), isLegacyError(missingMessage))
})
