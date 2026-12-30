import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { sql } from 'drizzle-orm'
import type postgres from 'postgres'
import { parseDatabaseEnv } from '../src/shared/env.js'
import { loadLocalEnv } from '../src/shared/loadEnv.js'
import { createDatabaseClient } from '../src/shared/postgresConfig.js'
import { runMigrations } from '../src/scripts/migrate.js'
import { createTestDatabase } from './support/testDatabase.js'

async function migrationCount(client: postgres.Sql, schema: string): Promise<number> {
  const rows = await client.unsafe(
    `SELECT count(*)::int AS count FROM "${schema}"."__drizzle_migrations"`,
  )
  const value = rows[0]?.count
  return typeof value === 'number' ? value : Number(value)
}

test('runMigrations aplica las migraciones Drizzle de forma idempotente en un esquema aislado', async (t: TestContext) => {
  loadLocalEnv()
  const databaseEnv = parseDatabaseEnv({ ...process.env, NODE_ENV: 'test' })
  const schema = `test_migrate_${randomUUID().replaceAll('-', '')}`
  const client = createDatabaseClient(databaseEnv, { max: 1, onnotice: () => {} })

  t.after(async () => {
    try {
      await client.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    } finally {
      await client.end({ timeout: 5 })
    }
  })

  await client.unsafe(`CREATE SCHEMA "${schema}"`)
  await client.unsafe(`SET search_path TO "${schema}"`)

  await runMigrations(client, undefined, schema)
  const firstCount = await migrationCount(client, schema)
  assert.equal(firstCount, 17)

  const authColumns = (await client.unsafe(
    `SELECT table_name, column_name, is_nullable FROM information_schema.columns
      WHERE table_schema = $1
        AND table_name IN ('auth_users', 'auth_sessions', 'auth_accounts', 'auth_verifications')
      ORDER BY table_name, column_name`,
    [schema],
  )) as unknown as Array<{ table_name: string; column_name: string; is_nullable: string }>
  const authColumnsByTable = new Map<string, Map<string, string>>()
  for (const row of authColumns) {
    let table = authColumnsByTable.get(row.table_name)
    if (table === undefined) {
      table = new Map()
      authColumnsByTable.set(row.table_name, table)
    }
    table.set(row.column_name, row.is_nullable)
  }
  assert.deepStrictEqual([...authColumnsByTable.keys()], [
    'auth_accounts',
    'auth_sessions',
    'auth_users',
    'auth_verifications',
  ])
  for (const column of [
    'id',
    'name',
    'email',
    'email_verified',
    'role',
    'banned',
    'ban_reason',
    'ban_expires',
    'created_at',
    'updated_at',
  ]) {
    assert.ok(authColumnsByTable.get('auth_users')?.has(column), `missing auth_users.${column}`)
  }
  assert.equal(authColumnsByTable.get('auth_sessions')?.has('impersonated_by'), true)
  assert.equal(authColumnsByTable.get('auth_accounts')?.has('password'), true)
  assert.equal(authColumnsByTable.get('auth_verifications')?.has('identifier'), true)

  const ownershipColumns = [
    ...((await client.unsafe(
      `SELECT table_name, column_name, is_nullable FROM information_schema.columns
        WHERE table_schema = $1
          AND table_name IN ('trips', 'expenses')
          AND column_name = 'user_id'
        ORDER BY table_name`,
      [schema],
    )) as unknown as Array<{ table_name: string; column_name: string; is_nullable: string }>),
  ]
  assert.deepStrictEqual(ownershipColumns, [
    { table_name: 'expenses', column_name: 'user_id', is_nullable: 'NO' },
    { table_name: 'trips', column_name: 'user_id', is_nullable: 'NO' },
  ])
  const freshPlaceholders = (await client.unsafe(
    `SELECT count(*)::int AS count FROM "${schema}"."auth_users" WHERE "id" = 'legacy-fleet-owner'`,
  )) as unknown as Array<{ count?: unknown }>
  assert.equal(freshPlaceholders[0]?.count, 0)

  const ownershipForeignKeys = [
    ...((await client.unsafe(
      `SELECT tc.table_name, kcu.column_name, ccu.table_name AS referenced_table,
              ccu.column_name AS referenced_column, rc.delete_rule
         FROM information_schema.table_constraints tc
         JOIN information_schema.key_column_usage kcu
           ON kcu.constraint_schema = tc.constraint_schema
          AND kcu.constraint_name = tc.constraint_name
         JOIN information_schema.referential_constraints rc
           ON rc.constraint_schema = tc.constraint_schema
          AND rc.constraint_name = tc.constraint_name
         JOIN information_schema.key_column_usage ccu
           ON ccu.constraint_schema = rc.unique_constraint_schema
          AND ccu.constraint_name = rc.unique_constraint_name
        WHERE tc.table_schema = $1
          AND tc.constraint_type = 'FOREIGN KEY'
          AND tc.table_name IN ('trips', 'expenses')
          AND kcu.column_name = 'user_id'
        ORDER BY tc.table_name`,
      [schema],
    )) as unknown as Array<{
      table_name: string
      column_name: string
      referenced_table: string
      referenced_column: string
      delete_rule: string
    }>),
  ]
  assert.deepStrictEqual(ownershipForeignKeys, [
    {
      table_name: 'expenses',
      column_name: 'user_id',
      referenced_table: 'auth_users',
      referenced_column: 'id',
      delete_rule: 'RESTRICT',
    },
    {
      table_name: 'trips',
      column_name: 'user_id',
      referenced_table: 'auth_users',
      referenced_column: 'id',
      delete_rule: 'RESTRICT',
    },
  ])

  const deletedAtColumns = [
    ...((await client.unsafe(
      `SELECT table_name, is_nullable FROM information_schema.columns
        WHERE table_schema = $1 AND column_name = 'deleted_at'
          AND table_name IN ('trips', 'expenses')
        ORDER BY table_name`,
      [schema],
    )) as unknown as Array<{ table_name: string; is_nullable: string }>),
  ]
  assert.deepStrictEqual(deletedAtColumns, [
    { table_name: 'expenses', is_nullable: 'YES' },
    { table_name: 'trips', is_nullable: 'YES' },
  ])

  const deliveryDateColumns = [
    ...((await client.unsafe(
      `SELECT table_name, column_name, is_nullable FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = 'trips' AND column_name = 'delivery_date'`,
      [schema],
    )) as unknown as Array<{ table_name: string; column_name: string; is_nullable: string }>),
  ]
  assert.deepStrictEqual(deliveryDateColumns, [
    { table_name: 'trips', column_name: 'delivery_date', is_nullable: 'YES' },
  ])

  const freightValueColumns = [
    ...((await client.unsafe(
      `SELECT table_name, column_name, is_nullable FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = 'trips' AND column_name = 'freight_value'`,
      [schema],
    )) as unknown as Array<{ table_name: string; column_name: string; is_nullable: string }>),
  ]
  assert.deepStrictEqual(freightValueColumns, [
    { table_name: 'trips', column_name: 'freight_value', is_nullable: 'YES' },
  ])

  const paymentMethodColumns = [
    ...((await client.unsafe(
      `SELECT table_name, column_name, is_nullable FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = 'fuel_loads' AND column_name = 'payment_method'`,
      [schema],
    )) as unknown as Array<{ table_name: string; column_name: string; is_nullable: string }>),
  ]
  assert.deepStrictEqual(paymentMethodColumns, [
    { table_name: 'fuel_loads', column_name: 'payment_method', is_nullable: 'YES' },
  ])

  const fuelCreditColumns = [
    ...((await client.unsafe(
      `SELECT table_name, column_name, is_nullable, column_default
         FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = 'fuel_loads'
          AND column_name IN ('fuel_date', 'fuel_guide', 'credit_paid', 'credit_paid_at')
        ORDER BY column_name`,
      [schema],
    )) as unknown as Array<{
      table_name: string
      column_name: string
      is_nullable: string
      column_default: string | null
    }>),
  ]
  assert.deepStrictEqual(fuelCreditColumns, [
    { table_name: 'fuel_loads', column_name: 'credit_paid', is_nullable: 'NO', column_default: 'false' },
    { table_name: 'fuel_loads', column_name: 'credit_paid_at', is_nullable: 'YES', column_default: null },
    { table_name: 'fuel_loads', column_name: 'fuel_date', is_nullable: 'YES', column_default: null },
    { table_name: 'fuel_loads', column_name: 'fuel_guide', is_nullable: 'YES', column_default: null },
  ])

  const advanceCategoryColumns = [
    ...((await client.unsafe(
      `SELECT table_name, column_name, is_nullable, column_default
         FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = 'advances' AND column_name = 'category'`,
      [schema],
    )) as unknown as Array<{
      table_name: string
      column_name: string
      is_nullable: string
      column_default: string | null
    }>),
  ]
  assert.deepStrictEqual(advanceCategoryColumns, [
    {
      table_name: 'advances',
      column_name: 'category',
      is_nullable: 'YES',
      column_default: null,
    },
  ])

  const expectedIndexes = [
    'expenses_trip_id_position_idx',
    'fuel_loads_trip_id_position_idx',
    'advances_trip_id_position_idx',
    'expenses_position_idx',
    'trips_user_id_idx',
    'expenses_user_id_idx',
    'fuel_loads_credit_idx',
  ]
  const indexRows = (await client.unsafe(
    `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1`,
    [schema],
  )) as unknown as Array<{ indexname: string; indexdef: string }>
  const indexByName = new Map(indexRows.map((row) => [row.indexname, row.indexdef]))
  for (const name of expectedIndexes) {
    const definition = indexByName.get(name)
    assert.ok(definition !== undefined, `missing index ${name}`)
    assert.equal(definition.includes('UNIQUE'), false, definition)
  }

  await runMigrations(client, undefined, schema)
  assert.equal(await migrationCount(client, schema), firstCount)

  const rows = await client.unsafe(`SELECT to_regclass('${schema}.trips') AS table_name`)
  assert.ok(rows[0]?.table_name !== null && rows[0]?.table_name !== undefined)
})

test('las migraciones crean los índices aditivos no únicos de fletes y gastos', async (t: TestContext) => {
  const testDatabase = await createTestDatabase('test_indexes')
  t.after(async () => {
    await testDatabase.drop()
  })

  const expected = [
    'expenses_trip_id_position_idx',
    'fuel_loads_trip_id_position_idx',
    'advances_trip_id_position_idx',
    'expenses_position_idx',
    'trips_user_id_idx',
    'expenses_user_id_idx',
    'fuel_loads_credit_idx',
  ]
  const result = await testDatabase.database.execute(sql`
    SELECT indexname, indexdef
    FROM pg_indexes
    WHERE schemaname = current_schema()
  `)
  const rows = result as unknown as Array<{ indexname: string; indexdef: string }>
  const byName = new Map(rows.map((row) => [row.indexname, row.indexdef]))

  for (const name of expected) {
    const definition = byName.get(name)
    assert.ok(definition !== undefined, `missing index ${name}`)
    assert.equal(definition.includes('UNIQUE'), false, definition)
  }
  assert.match(byName.get('expenses_trip_id_position_idx') ?? '', /\(trip_id, "?position"?\)/)
  assert.match(byName.get('fuel_loads_trip_id_position_idx') ?? '', /\(trip_id, "?position"?\)/)
  assert.match(byName.get('advances_trip_id_position_idx') ?? '', /\(trip_id, "?position"?\)/)
  assert.match(byName.get('expenses_position_idx') ?? '', /\("?position"?\)/)
  assert.match(byName.get('trips_user_id_idx') ?? '', /\("?user_id"?\)/)
  assert.match(byName.get('expenses_user_id_idx') ?? '', /\("?user_id"?\)/)
  assert.match(
    byName.get('fuel_loads_credit_idx') ?? '',
    /\("?trip_id"?, "?payment_method"?, "?credit_paid"?, "?fuel_date"?\)/,
  )
})

test('runMigrations recupera índices concurrentes ya creados o inválidos tras un fallo parcial', async (t: TestContext) => {
  loadLocalEnv()
  const databaseEnv = parseDatabaseEnv({ ...process.env, NODE_ENV: 'test' })
  const schema = `test_concurrent_recovery_${randomUUID().replaceAll('-', '')}`
  const client = createDatabaseClient(databaseEnv, { max: 1, onnotice: () => {} })
  const folder = mkdtempSync(join(tmpdir(), 'gestion-rutas-migrations-'))
  t.after(async () => {
    rmSync(folder, { recursive: true, force: true })
    try {
      await client.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    } finally {
      await client.end({ timeout: 5 })
    }
  })

  mkdirSync(join(folder, 'meta'), { recursive: true })
  writeFileSync(
    join(folder, 'meta', '_journal.json'),
    JSON.stringify({
      version: '7',
      dialect: 'postgresql',
      entries: [
        {
          idx: 0,
          version: '7',
          when: 1797900000000,
          tag: '0000_concurrent_recovery',
          breakpoints: true,
        },
      ],
    }),
  )
  writeFileSync(
    join(folder, '0000_concurrent_recovery.sql'),
    'CREATE UNIQUE INDEX CONCURRENTLY "recovery_unique_idx" ON "recovery_table" ("value");',
  )

  await client.unsafe(`CREATE SCHEMA "${schema}"`)
  await client.unsafe(`SET search_path TO "${schema}"`)
  await client.unsafe('CREATE TABLE "recovery_table" ("value" integer NOT NULL)')
  await client.unsafe('INSERT INTO "recovery_table" ("value") VALUES (1), (1)')

  await assert.rejects(() => runMigrations(client, folder, schema))
  await client.unsafe('DELETE FROM "recovery_table" WHERE ctid = (SELECT max(ctid) FROM "recovery_table")')
  await runMigrations(client, folder, schema)

  const rows = (await client.unsafe(
    `select i.indisvalid from pg_index i
       join pg_class c on c.oid = i.indexrelid
       join pg_namespace n on n.oid = c.relnamespace
      where c.relname = 'recovery_unique_idx' and n.nspname = $1`,
    [schema],
  )) as unknown as Array<{ indisvalid?: boolean }>
  assert.equal(rows[0]?.indisvalid, true)
  assert.equal(await migrationCount(client, schema), 1)

  await client.unsafe(`DELETE FROM "${schema}"."__drizzle_migrations"`)
  await runMigrations(client, folder, schema)
  assert.equal(await migrationCount(client, schema), 1)
})

test('las migraciones adoptan filas existentes con un dueño provisional y 0009 quita la transferencia automática', async (t: TestContext) => {
  loadLocalEnv()
  const databaseEnv = parseDatabaseEnv({ ...process.env, NODE_ENV: 'test' })
  const schema = `test_migrate_0008_${randomUUID().replaceAll('-', '')}`
  const client = createDatabaseClient(databaseEnv, { max: 1, onnotice: () => {} })
  const legacyFolder = mkdtempSync(join(tmpdir(), 'gestion-rutas-legacy-migrations-'))

  t.after(async () => {
    rmSync(legacyFolder, { recursive: true, force: true })
    try {
      await client.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    } finally {
      await client.end({ timeout: 5 })
    }
  })

  const journal = JSON.parse(
    readFileSync(new URL('../drizzle/meta/_journal.json', import.meta.url), 'utf8'),
  ) as {
    version: string
    dialect: string
    entries: Array<{ idx: number; version: string; when: number; tag: string; breakpoints: boolean }>
  }
  const legacyEntries = journal.entries.filter((entry) => entry.idx < 7)
  mkdirSync(join(legacyFolder, 'meta'), { recursive: true })
  writeFileSync(
    join(legacyFolder, 'meta', '_journal.json'),
    JSON.stringify({ ...journal, entries: legacyEntries }),
  )
  for (const entry of legacyEntries) {
    const fileName = `${entry.tag}.sql`
    writeFileSync(
      join(legacyFolder, fileName),
      readFileSync(new URL(`../drizzle/${fileName}`, import.meta.url)),
    )
  }

  await client.unsafe(`CREATE SCHEMA "${schema}"`)
  await client.unsafe(`SET search_path TO "${schema}"`)
  await runMigrations(client, legacyFolder, schema)
  assert.equal(await migrationCount(client, schema), 7)

  const userIdColumn = async (table: string): Promise<unknown[]> => [
    ...((await client.unsafe(
      `SELECT column_name, is_nullable FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = $2 AND column_name = 'user_id'`,
      [schema, table],
    )) as unknown as unknown[]),
  ]
  const rowCount = async (table: string): Promise<number> => {
    const rows = (await client.unsafe(
      `SELECT count(*)::int AS count FROM "${table}"`,
    )) as unknown as Array<{ count?: unknown }>
    return Number(rows[0]?.count)
  }

  await client.unsafe(
    `INSERT INTO "trips" ("id", "updated_at", "date", "guide", "origin", "destination", "product", "departure", "arrival", "notes")
     VALUES ('legacy-trip', '2026-01-01T00:00:00.000Z', '', '', '', '', '', '', '', '')`,
  )
  await client.unsafe(
    `INSERT INTO "fuel_loads" ("trip_id", "id", "position") VALUES ('legacy-trip', 'legacy-load', 0)`,
  )
  await client.unsafe(
    `INSERT INTO "advances" ("trip_id", "id", "position", "date", "concept")
     VALUES ('legacy-trip', 'legacy-advance', 0, '', '')`,
  )
  await client.unsafe(
    `INSERT INTO "expenses" ("id", "trip_id", "position", "date", "concept", "amount", "category", "needs_review")
     VALUES ('legacy-expense', 'legacy-trip', 0, '', '', NULL, 'other', false)`,
  )
  await runMigrations(client, undefined, schema)
  assert.equal(await migrationCount(client, schema), 17)
  assert.equal(await rowCount('trips'), 1)
  assert.equal(await rowCount('expenses'), 1)
  assert.equal(await rowCount('fuel_loads'), 1)
  assert.equal(await rowCount('advances'), 1)
  assert.deepStrictEqual(await userIdColumn('trips'), [
    { column_name: 'user_id', is_nullable: 'NO' },
  ])
  assert.deepStrictEqual(await userIdColumn('expenses'), [
    { column_name: 'user_id', is_nullable: 'NO' },
  ])
  const tripRows = (await client.unsafe(
    `SELECT id, user_id, delivery_date, freight_value FROM "trips"`,
  )) as unknown as Array<{
    id: string
    user_id: string
    delivery_date: string | null
    freight_value: number | null
  }>
  assert.deepStrictEqual([...tripRows], [
    {
      id: 'legacy-trip',
      user_id: 'legacy-fleet-owner',
      delivery_date: null,
      freight_value: null,
    },
  ])
  const expenseRows = (await client.unsafe(
    `SELECT id, user_id FROM "expenses"`,
  )) as unknown as Array<{ id: string; user_id: string }>
  assert.deepStrictEqual([...expenseRows], [{ id: 'legacy-expense', user_id: 'legacy-fleet-owner' }])
  const owners = (await client.unsafe(
    `SELECT id, name, email, email_verified, role, banned, ban_reason FROM "auth_users"`,
  )) as unknown as Array<Record<string, unknown>>
  assert.deepStrictEqual([...owners], [
    {
      id: 'legacy-fleet-owner',
      name: 'Datos anteriores',
      email: 'legacy-fleet-owner@legacy.invalid',
      email_verified: true,
      role: 'user',
      banned: true,
      ban_reason: 'Pending explicit fleet assignment',
    },
  ])

  await client.unsafe(
    `INSERT INTO "auth_users" ("id", "name", "email", "email_verified", "role")
     VALUES ('admin-test', 'Administrador', 'admin-test@example.test', true, 'admin')`,
  )
  await client.unsafe(
    `INSERT INTO "auth_accounts" ("id", "account_id", "provider_id", "user_id")
     VALUES ('account-admin-test', 'admin-test', 'credential', 'admin-test')`,
  )

  const remainingPlaceholders = (await client.unsafe(
    `SELECT count(*)::int AS count FROM "auth_users" WHERE "id" = 'legacy-fleet-owner'`,
  )) as unknown as Array<{ count?: unknown }>
  assert.equal(Number(remainingPlaceholders[0]?.count), 1)
  const retainedTrips = (await client.unsafe(
    `SELECT id, user_id FROM "trips"`,
  )) as unknown as Array<{ id: string; user_id: string }>
  assert.deepStrictEqual([...retainedTrips], [
    { id: 'legacy-trip', user_id: 'legacy-fleet-owner' },
  ])
  const retainedExpenses = (await client.unsafe(
    `SELECT id, user_id FROM "expenses"`,
  )) as unknown as Array<{ id: string; user_id: string }>
  assert.deepStrictEqual([...retainedExpenses], [
    { id: 'legacy-expense', user_id: 'legacy-fleet-owner' },
  ])
  assert.equal(await rowCount('trips'), 1)
  assert.equal(await rowCount('expenses'), 1)
  assert.equal(await rowCount('fuel_loads'), 1)
  assert.equal(await rowCount('advances'), 1)
  const childRows = (await client.unsafe(
    `SELECT
       (SELECT count(*)::int FROM "fuel_loads" WHERE "trip_id" = 'legacy-trip') AS fuel_loads,
       (SELECT count(*)::int FROM "advances" WHERE "trip_id" = 'legacy-trip') AS advances`,
  )) as unknown as Array<{ fuel_loads: number; advances: number }>
  assert.deepStrictEqual([...childRows], [{ fuel_loads: 1, advances: 1 }])
})

test('0011 agrega payment_method y convierte el gasto legado de combustible sin duplicar ni borrar datos ajenos', async (t: TestContext) => {
  loadLocalEnv()
  const databaseEnv = parseDatabaseEnv({ ...process.env, NODE_ENV: 'test' })
  const schema = `test_migrate_0011_${randomUUID().replaceAll('-', '')}`
  const client = createDatabaseClient(databaseEnv, { max: 1, onnotice: () => {} })
  const preFolder = mkdtempSync(join(tmpdir(), 'gestion-rutas-pre0011-'))

  t.after(async () => {
    rmSync(preFolder, { recursive: true, force: true })
    try {
      await client.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    } finally {
      await client.end({ timeout: 5 })
    }
  })

  const journal = JSON.parse(
    readFileSync(new URL('../drizzle/meta/_journal.json', import.meta.url), 'utf8'),
  ) as {
    version: string
    dialect: string
    entries: Array<{ idx: number; version: string; when: number; tag: string; breakpoints: boolean }>
  }
  const entries = journal.entries.filter((entry) => entry.idx < 11)
  mkdirSync(join(preFolder, 'meta'), { recursive: true })
  writeFileSync(
    join(preFolder, 'meta', '_journal.json'),
    JSON.stringify({ ...journal, entries }),
  )
  for (const entry of entries) {
    const fileName = `${entry.tag}.sql`
    writeFileSync(
      join(preFolder, fileName),
      readFileSync(new URL(`../drizzle/${fileName}`, import.meta.url)),
    )
  }

  await client.unsafe(`CREATE SCHEMA "${schema}"`)
  await client.unsafe(`SET search_path TO "${schema}"`)
  await runMigrations(client, preFolder, schema)
  assert.equal(await migrationCount(client, schema), 11)

  await client.unsafe(
    `INSERT INTO "auth_users" ("id", "name", "email", "email_verified", "role")
     VALUES ('owner-1', 'Conductor', 'owner-1@example.test', true, 'user')`,
  )
  await client.unsafe(
    `INSERT INTO "trips" ("id", "updated_at", "date", "guide", "origin", "destination", "product", "departure", "arrival", "notes", "user_id")
     VALUES ('legacy-fuel-trip', '2026-01-01T00:00:00.000Z', '2026-01-01', '', '', '', '', '', '', '', 'owner-1')`,
  )
  await client.unsafe(
    `INSERT INTO "fuel_loads" ("trip_id", "id", "position", "odometer", "liters", "amount")
     VALUES
       ('legacy-fuel-trip', 'existing-load', 0, 1000, 10, 50000),
       ('legacy-fuel-trip', 'legacy-expense-legacy-colision', 5, 2000, 20, 100000)`,
  )
  await client.unsafe(
    `INSERT INTO "expenses" ("id", "trip_id", "position", "date", "concept", "amount", "category", "needs_review", "user_id")
     VALUES
       ('legacy-petroleo', 'legacy-fuel-trip', 0, '', 'Petroleo', 587103, 'fuel', false, 'owner-1'),
       ('legacy-peaje', 'legacy-fuel-trip', 1, '', 'Peaje', 5000, 'toll', false, 'owner-1'),
       ('legacy-colision', 'legacy-fuel-trip', 2, '', 'Petroleo', 123456, 'fuel', false, 'owner-1')`,
  )

  await runMigrations(client, undefined, schema)
  assert.equal(await migrationCount(client, schema), 17)

  const loads = (await client.unsafe(
    `SELECT "id", "position", "odometer", "liters", "amount", "payment_method"
       FROM "fuel_loads" WHERE "trip_id" = 'legacy-fuel-trip' ORDER BY "position"`,
  )) as unknown as Array<{
    id: string
    position: number
    odometer: number | null
    liters: number | null
    amount: number | null
    payment_method: string | null
  }>
  assert.deepStrictEqual([...loads], [
    {
      id: 'existing-load',
      position: 0,
      odometer: 1000,
      liters: 10,
      amount: 50000,
      payment_method: null,
    },
    {
      id: 'legacy-expense-legacy-colision',
      position: 5,
      odometer: 2000,
      liters: 20,
      amount: 100000,
      payment_method: null,
    },
    {
      id: 'legacy-expense-legacy-petroleo',
      position: 6,
      odometer: null,
      liters: null,
      amount: 587103,
      payment_method: null,
    },
  ])

  const expenses = (await client.unsafe(
    `SELECT "id", "category", "amount" FROM "expenses" ORDER BY "id"`,
  )) as unknown as Array<{ id: string; category: string; amount: number | null }>
  assert.deepStrictEqual([...expenses], [
    { id: 'legacy-colision', category: 'fuel', amount: 123456 },
    { id: 'legacy-peaje', category: 'toll', amount: 5000 },
  ])

  await runMigrations(client, undefined, schema)
  assert.equal(await migrationCount(client, schema), 17)
  const loadCount = (await client.unsafe(
    `SELECT count(*)::int AS count FROM "fuel_loads"`,
  )) as unknown as Array<{ count?: unknown }>
  assert.equal(Number(loadCount[0]?.count), 3)
})

test('0013 normaliza categorías desconocidas, conserva conceptos y fuel legado, y es idempotente', async (t: TestContext) => {
  loadLocalEnv()
  const databaseEnv = parseDatabaseEnv({ ...process.env, NODE_ENV: 'test' })
  const schema = `test_migrate_0013_${randomUUID().replaceAll('-', '')}`
  const client = createDatabaseClient(databaseEnv, { max: 1, onnotice: () => {} })
  const preFolder = mkdtempSync(join(tmpdir(), 'gestion-rutas-pre0013-'))

  t.after(async () => {
    rmSync(preFolder, { recursive: true, force: true })
    try {
      await client.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    } finally {
      await client.end({ timeout: 5 })
    }
  })

  const journal = JSON.parse(
    readFileSync(new URL('../drizzle/meta/_journal.json', import.meta.url), 'utf8'),
  ) as {
    version: string
    dialect: string
    entries: Array<{ idx: number; version: string; when: number; tag: string; breakpoints: boolean }>
  }
  const entries = journal.entries.filter((entry) => entry.idx < 13)
  mkdirSync(join(preFolder, 'meta'), { recursive: true })
  writeFileSync(
    join(preFolder, 'meta', '_journal.json'),
    JSON.stringify({ ...journal, entries }),
  )
  for (const entry of entries) {
    const fileName = `${entry.tag}.sql`
    writeFileSync(
      join(preFolder, fileName),
      readFileSync(new URL(`../drizzle/${fileName}`, import.meta.url)),
    )
  }

  await client.unsafe(`CREATE SCHEMA "${schema}"`)
  await client.unsafe(`SET search_path TO "${schema}"`)
  await runMigrations(client, preFolder, schema)
  assert.equal(await migrationCount(client, schema), 13)

  await client.unsafe(
    `INSERT INTO "auth_users" ("id", "name", "email", "email_verified", "role")
     VALUES ('owner-1', 'Conductor', 'owner-1@example.test', true, 'user')`,
  )
  await client.unsafe(
    `INSERT INTO "trips" ("id", "updated_at", "date", "guide", "origin", "destination", "product", "departure", "arrival", "notes", "user_id")
     VALUES ('trip-1', '2026-01-01T00:00:00.000Z', '2026-01-01', '', '', '', '', '', '', '', 'owner-1')`,
  )
  await client.unsafe(
    `INSERT INTO "expenses" ("id", "trip_id", "position", "date", "concept", "amount", "category", "needs_review", "user_id")
     VALUES
       ('legacy-unknown', 'trip-1', 0, '', 'Café', 1000, 'supermercado', false, 'owner-1'),
       ('legacy-fuel', 'trip-1', 1, '', 'Petroleo', 2000, 'fuel', false, 'owner-1'),
       ('legacy-other', 'trip-1', 2, '', 'Almuerzo', 3000, 'other', false, 'owner-1')`,
  )

  await runMigrations(client, undefined, schema)
  assert.equal(await migrationCount(client, schema), 17)

  const rows = (await client.unsafe(
    `SELECT "id", "concept", "category" FROM "expenses" ORDER BY "id"`,
  )) as unknown as Array<{ id: string; concept: string; category: string }>
  assert.deepStrictEqual([...rows], [
    { id: 'legacy-fuel', concept: 'Petroleo', category: 'fuel' },
    { id: 'legacy-other', concept: 'Almuerzo', category: 'other' },
    { id: 'legacy-unknown', concept: 'Café', category: 'other' },
  ])

  await assert.rejects(() =>
    client.unsafe(
      `INSERT INTO "expenses" ("id", "trip_id", "position", "date", "concept", "amount", "category", "needs_review", "user_id")
       VALUES ('invalid-category', 'trip-1', 3, '', 'X', 1, 'invalida', false, 'owner-1')`,
    ),
  )

  await runMigrations(client, undefined, schema)
  assert.equal(await migrationCount(client, schema), 17)
  const unchanged = (await client.unsafe(
    `SELECT "id", "concept", "category" FROM "expenses" ORDER BY "id"`,
  )) as unknown as Array<{ id: string; concept: string; category: string }>
  assert.deepStrictEqual([...unchanged], rows.map((row) => ({ ...row })))
})


test('0014 agrega campos de crédito sobre fuel_loads, guía única por flete y fares en el catálogo de gastos', async (t: TestContext) => {
  loadLocalEnv()
  const databaseEnv = parseDatabaseEnv({ ...process.env, NODE_ENV: 'test' })
  const schema = `test_migrate_0014_${randomUUID().replaceAll('-', '')}`
  const client = createDatabaseClient(databaseEnv, { max: 1, onnotice: () => {} })
  const preFolder = mkdtempSync(join(tmpdir(), 'gestion-rutas-pre0014-'))

  t.after(async () => {
    rmSync(preFolder, { recursive: true, force: true })
    try {
      await client.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    } finally {
      await client.end({ timeout: 5 })
    }
  })

  const journal = JSON.parse(
    readFileSync(new URL('../drizzle/meta/_journal.json', import.meta.url), 'utf8'),
  ) as {
    version: string
    dialect: string
    entries: Array<{ idx: number; version: string; when: number; tag: string; breakpoints: boolean }>
  }
  const entries = journal.entries.filter((entry) => entry.idx < 14)
  mkdirSync(join(preFolder, 'meta'), { recursive: true })
  writeFileSync(
    join(preFolder, 'meta', '_journal.json'),
    JSON.stringify({ ...journal, entries }),
  )
  for (const entry of entries) {
    const fileName = `${entry.tag}.sql`
    writeFileSync(
      join(preFolder, fileName),
      readFileSync(new URL(`../drizzle/${fileName}`, import.meta.url)),
    )
  }

  await client.unsafe(`CREATE SCHEMA "${schema}"`)
  await client.unsafe(`SET search_path TO "${schema}"`)
  await runMigrations(client, preFolder, schema)
  assert.equal(await migrationCount(client, schema), 14)

  await client.unsafe(
    `INSERT INTO "auth_users" ("id", "name", "email", "email_verified", "role")
     VALUES ('owner-1', 'Conductor', 'owner-1@example.test', true, 'user')`,
  )
  await client.unsafe(
    `INSERT INTO "trips" ("id", "updated_at", "date", "guide", "origin", "destination", "product", "departure", "arrival", "notes", "user_id")
     VALUES
       ('trip-1', '2026-01-01T00:00:00.000Z', '2026-01-01', '', '', '', '', '', '', '', 'owner-1'),
       ('trip-2', '2026-01-01T00:00:00.000Z', '2026-01-01', '', '', '', '', '', '', '', 'owner-1')`,
  )
  await client.unsafe(
    `INSERT INTO "fuel_loads" ("trip_id", "id", "position", "odometer", "liters", "amount", "payment_method")
     VALUES ('trip-1', 'legacy-load', 0, 1000, 10, 50000, NULL)`,
  )
  await client.unsafe(
    `INSERT INTO "expenses" ("id", "trip_id", "position", "date", "concept", "amount", "category", "needs_review", "user_id")
     VALUES
       ('legacy-fuel', 'trip-1', 0, '', 'Petroleo', 1000, 'fuel', false, 'owner-1'),
       ('legacy-other', 'trip-1', 1, '', '', 2000, 'other', false, 'owner-1')`,
  )

  await runMigrations(client, undefined, schema)
  assert.equal(await migrationCount(client, schema), 17)

  const legacyLoads = (await client.unsafe(
    `SELECT "fuel_date", "fuel_guide", "credit_paid", "credit_paid_at"
       FROM "fuel_loads" WHERE "trip_id" = 'trip-1' AND "id" = 'legacy-load'`,
  )) as unknown as Array<{
    fuel_date: string | null
    fuel_guide: string | null
    credit_paid: boolean
    credit_paid_at: string | null
  }>
  assert.deepStrictEqual([...legacyLoads], [
    { fuel_date: null, fuel_guide: null, credit_paid: false, credit_paid_at: null },
  ])

  await client.unsafe(
    `INSERT INTO "expenses" ("id", "trip_id", "position", "date", "concept", "amount", "category", "needs_review", "user_id")
     VALUES ('fares-row', 'trip-1', 2, '', 'Pasajes', 3000, 'fares', false, 'owner-1')`,
  )
  await assert.rejects(() =>
    client.unsafe(
      `INSERT INTO "expenses" ("id", "trip_id", "position", "date", "concept", "amount", "category", "needs_review", "user_id")
       VALUES ('invalid-category', 'trip-1', 3, '', 'X', 1, 'invalida', false, 'owner-1')`,
    ),
  )
  const expenseRows = (await client.unsafe(
    `SELECT "id", "category" FROM "expenses" ORDER BY "id"`,
  )) as unknown as Array<{ id: string; category: string }>
  assert.deepStrictEqual([...expenseRows], [
    { id: 'fares-row', category: 'fares' },
    { id: 'legacy-fuel', category: 'fuel' },
    { id: 'legacy-other', category: 'other' },
  ])

  await client.unsafe(
    `INSERT INTO "fuel_loads" ("trip_id", "id", "position", "fuel_date", "fuel_guide", "payment_method", "credit_paid")
     VALUES
       ('trip-1', 'guide-a', 1, '2026-03-14', 'G-001', 'shell', true),
       ('trip-1', 'null-guide', 2, NULL, NULL, NULL, false),
       ('trip-1', 'null-guide-2', 3, NULL, NULL, NULL, false),
       ('trip-2', 'other-trip-guide', 0, '2026-03-14', 'g-001', 'copec', false)`,
  )
  await assert.rejects(() =>
    client.unsafe(
      `INSERT INTO "fuel_loads" ("trip_id", "id", "position", "fuel_guide")
       VALUES ('trip-1', 'duplicate-guide', 4, '  g-001  ')`,
    ),
  )

  const indexes = (await client.unsafe(
    `SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1`,
    [schema],
  )) as unknown as Array<{ indexname: string; indexdef: string }>
  const indexByName = new Map(indexes.map((row) => [row.indexname, row.indexdef]))
  assert.match(
    indexByName.get('fuel_loads_trip_id_fuel_guide_unique_idx') ?? '',
    /UNIQUE INDEX/,
  )
  assert.match(
    indexByName.get('fuel_loads_trip_id_fuel_guide_unique_idx') ?? '',
    /lower\(btrim\(\(?fuel_guide/,
  )
  assert.equal(
    (indexByName.get('fuel_loads_credit_idx') ?? '').includes('UNIQUE'),
    false,
  )

  const migrationSql = readFileSync(new URL('../drizzle/0014_add_fuel_credit_expense_categories.sql', import.meta.url), 'utf8')
  for (let attempt = 0; attempt < 2; attempt += 1) {
    for (const chunk of migrationSql.split('--> statement-breakpoint')) {
      const statement = chunk.trim()
      if (statement !== '') await client.unsafe(statement)
    }
  }
  assert.equal(await migrationCount(client, schema), 17)
  const preservedLoads = (await client.unsafe(
    `SELECT "id", "fuel_guide", "credit_paid" FROM "fuel_loads" WHERE "trip_id" = 'trip-1' ORDER BY "position"`,
  )) as unknown as Array<{ id: string; fuel_guide: string | null; credit_paid: boolean }>
  assert.deepStrictEqual([...preservedLoads], [
    { id: 'legacy-load', fuel_guide: null, credit_paid: false },
    { id: 'guide-a', fuel_guide: 'G-001', credit_paid: true },
    { id: 'null-guide', fuel_guide: null, credit_paid: false },
    { id: 'null-guide-2', fuel_guide: null, credit_paid: false },
  ])
})

test('0015 agrega category nullable a advances con catálogo de abonos, preserva históricos y es idempotente', async (t: TestContext) => {
  loadLocalEnv()
  const databaseEnv = parseDatabaseEnv({ ...process.env, NODE_ENV: 'test' })
  const schema = `test_migrate_0015_${randomUUID().replaceAll('-', '')}`
  const client = createDatabaseClient(databaseEnv, { max: 1, onnotice: () => {} })
  const preFolder = mkdtempSync(join(tmpdir(), 'gestion-rutas-pre0015-'))

  t.after(async () => {
    rmSync(preFolder, { recursive: true, force: true })
    try {
      await client.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    } finally {
      await client.end({ timeout: 5 })
    }
  })

  const journal = JSON.parse(
    readFileSync(new URL('../drizzle/meta/_journal.json', import.meta.url), 'utf8'),
  ) as {
    version: string
    dialect: string
    entries: Array<{ idx: number; version: string; when: number; tag: string; breakpoints: boolean }>
  }
  const entries = journal.entries.filter((entry) => entry.idx < 15)
  mkdirSync(join(preFolder, 'meta'), { recursive: true })
  writeFileSync(
    join(preFolder, 'meta', '_journal.json'),
    JSON.stringify({ ...journal, entries }),
  )
  for (const entry of entries) {
    const fileName = `${entry.tag}.sql`
    writeFileSync(
      join(preFolder, fileName),
      readFileSync(new URL(`../drizzle/${fileName}`, import.meta.url)),
    )
  }

  await client.unsafe(`CREATE SCHEMA "${schema}"`)
  await client.unsafe(`SET search_path TO "${schema}"`)
  await runMigrations(client, preFolder, schema)
  assert.equal(await migrationCount(client, schema), 15)

  await client.unsafe(
    `INSERT INTO "auth_users" ("id", "name", "email", "email_verified", "role")
     VALUES ('owner-1', 'Conductor', 'owner-1@example.test', true, 'user')`,
  )
  await client.unsafe(
    `INSERT INTO "trips" ("id", "updated_at", "date", "guide", "origin", "destination", "product", "departure", "arrival", "notes", "user_id")
     VALUES ('trip-1', '2026-01-01T00:00:00.000Z', '2026-01-01', '', '', '', '', '', '', '', 'owner-1')`,
  )
  await client.unsafe(
    `INSERT INTO "advances" ("trip_id", "id", "position", "date", "concept", "amount")
     VALUES ('trip-1', 'legacy-advance', 0, '2026-03-01', 'Peaje histórico', 1000)`,
  )

  await runMigrations(client, undefined, schema)
  assert.equal(await migrationCount(client, schema), 17)

  const legacyRows = (await client.unsafe(
    `SELECT "id", "date", "concept", "amount", "category"
       FROM "advances" WHERE "id" = 'legacy-advance'`,
  )) as unknown as Array<{
    id: string
    date: string
    concept: string
    amount: number | null
    category: string | null
  }>
  assert.deepStrictEqual([...legacyRows], [
    {
      id: 'legacy-advance',
      date: '2026-03-01',
      concept: 'Peaje histórico',
      amount: 1000,
      category: null,
    },
  ])

  const validCategories = ['toll', 'parts', 'food', 'fares', 'other']
  for (const [index, category] of validCategories.entries()) {
    await client.unsafe(
      `INSERT INTO "advances" ("trip_id", "id", "position", "date", "concept", "amount", "category")
       VALUES ('trip-1', $1, $2, '', $3, NULL, $4)`,
      [`category-${category}`, index + 1, category === 'other' ? 'Estacionamiento' : '', category],
    )
  }
  await client.unsafe(
    `INSERT INTO "advances" ("trip_id", "id", "position", "date", "concept", "amount", "category")
     VALUES ('trip-1', 'empty-null', 6, '', '', NULL, NULL)`,
  )

  for (const invalidCategory of ['invalida', 'fuel-cash', '']) {
    await assert.rejects(() =>
      client.unsafe(
        `INSERT INTO "advances" ("trip_id", "id", "position", "date", "concept", "amount", "category")
         VALUES ('trip-1', $1, 7, '', '', NULL, $2)`,
        [`invalid-${invalidCategory || 'empty'}`, invalidCategory],
      ),
    )
  }

  const categoryRows = (await client.unsafe(
    `SELECT "id", "category", "concept" FROM "advances"
      WHERE "trip_id" = 'trip-1' ORDER BY "position"`,
  )) as unknown as Array<{ id: string; category: string | null; concept: string }>
  assert.deepStrictEqual([...categoryRows], [
    { id: 'legacy-advance', category: null, concept: 'Peaje histórico' },
    { id: 'category-toll', category: 'toll', concept: '' },
    { id: 'category-parts', category: 'parts', concept: '' },
    { id: 'category-food', category: 'food', concept: '' },
    { id: 'category-fares', category: 'fares', concept: '' },
    { id: 'category-other', category: 'other', concept: 'Estacionamiento' },
    { id: 'empty-null', category: null, concept: '' },
  ])

  const constraintRows = (await client.unsafe(
    `SELECT conname, pg_get_constraintdef(oid) AS definition
       FROM pg_constraint
      WHERE conname = 'advances_category_check'
        AND conrelid = $1::regclass`,
    [`${schema}.advances`],
  )) as unknown as Array<{ conname: string; definition: string }>
  assert.equal(constraintRows.length, 1)
  assert.match(constraintRows[0]?.definition ?? '', /category.*toll.*parts.*food.*fares.*fuel.*other/i)

  const migrationSql = readFileSync(new URL('../drizzle/0015_add_advance_category.sql', import.meta.url), 'utf8')
  for (let attempt = 0; attempt < 2; attempt += 1) {
    for (const chunk of migrationSql.split('--> statement-breakpoint')) {
      const statement = chunk.trim()
      if (statement !== '') await client.unsafe(statement)
    }
  }
  assert.equal(await migrationCount(client, schema), 17)
  const unchanged = (await client.unsafe(
    `SELECT "id", "category", "concept" FROM "advances"
      WHERE "trip_id" = 'trip-1' ORDER BY "position"`,
  )) as unknown as Array<{ id: string; category: string | null; concept: string }>
  assert.deepStrictEqual([...unchanged], categoryRows.map((row) => ({ ...row })))
})

test('0016 amplía el catálogo de abonos con fuel, preserva históricos y es idempotente', async (t: TestContext) => {
  loadLocalEnv()
  const databaseEnv = parseDatabaseEnv({ ...process.env, NODE_ENV: 'test' })
  const schema = `test_migrate_0016_${randomUUID().replaceAll('-', '')}`
  const client = createDatabaseClient(databaseEnv, { max: 1, onnotice: () => {} })
  const preFolder = mkdtempSync(join(tmpdir(), 'gestion-rutas-pre0016-'))

  t.after(async () => {
    rmSync(preFolder, { recursive: true, force: true })
    try {
      await client.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    } finally {
      await client.end({ timeout: 5 })
    }
  })

  const journal = JSON.parse(
    readFileSync(new URL('../drizzle/meta/_journal.json', import.meta.url), 'utf8'),
  ) as {
    version: string
    dialect: string
    entries: Array<{ idx: number; version: string; when: number; tag: string; breakpoints: boolean }>
  }
  const entries = journal.entries.filter((entry) => entry.idx < 16)
  mkdirSync(join(preFolder, 'meta'), { recursive: true })
  writeFileSync(
    join(preFolder, 'meta', '_journal.json'),
    JSON.stringify({ ...journal, entries }),
  )
  for (const entry of entries) {
    const fileName = `${entry.tag}.sql`
    writeFileSync(
      join(preFolder, fileName),
      readFileSync(new URL(`../drizzle/${fileName}`, import.meta.url)),
    )
  }

  await client.unsafe(`CREATE SCHEMA "${schema}"`)
  await client.unsafe(`SET search_path TO "${schema}"`)
  await runMigrations(client, preFolder, schema)
  assert.equal(await migrationCount(client, schema), 16)

  await client.unsafe(
    `INSERT INTO "auth_users" ("id", "name", "email", "email_verified", "role")
     VALUES ('owner-1', 'Conductor', 'owner-1@example.test', true, 'user')`,
  )
  await client.unsafe(
    `INSERT INTO "trips" ("id", "updated_at", "date", "guide", "origin", "destination", "product", "departure", "arrival", "notes", "user_id")
     VALUES ('trip-1', '2026-01-01T00:00:00.000Z', '2026-01-01', '', '', '', '', '', '', '', 'owner-1')`,
  )
  await client.unsafe(
    `INSERT INTO "advances" ("trip_id", "id", "position", "date", "concept", "amount", "category")
     VALUES ('trip-1', 'legacy-advance', 0, '2026-03-01', 'Peaje histórico', 1000, 'toll')`,
  )

  await runMigrations(client, undefined, schema)
  assert.equal(await migrationCount(client, schema), 17)

  await client.unsafe(
    `INSERT INTO "advances" ("trip_id", "id", "position", "date", "concept", "amount", "category")
     VALUES ('trip-1', 'fuel-advance', 1, '2026-03-02', 'Petróleo', 20000, 'fuel')`,
  )
  for (const invalidCategory of ['invalida', 'fuel-cash', '']) {
    await assert.rejects(() =>
      client.unsafe(
        `INSERT INTO "advances" ("trip_id", "id", "position", "date", "concept", "amount", "category")
         VALUES ('trip-1', $1, 2, '', '', NULL, $2)`,
        [`invalid-${invalidCategory || 'empty'}`, invalidCategory],
      ),
    )
  }

  const rows = (await client.unsafe(
    `SELECT "id", "category", "concept" FROM "advances"
      WHERE "trip_id" = 'trip-1' ORDER BY "position"`,
  )) as unknown as Array<{ id: string; category: string | null; concept: string }>
  assert.deepStrictEqual([...rows], [
    { id: 'legacy-advance', category: 'toll', concept: 'Peaje histórico' },
    { id: 'fuel-advance', category: 'fuel', concept: 'Petróleo' },
  ])

  const constraintRows = (await client.unsafe(
    `SELECT conname, pg_get_constraintdef(oid) AS definition
       FROM pg_constraint
      WHERE conname = 'advances_category_check'
        AND conrelid = $1::regclass`,
    [`${schema}.advances`],
  )) as unknown as Array<{ conname: string; definition: string }>
  assert.equal(constraintRows.length, 1)
  assert.match(constraintRows[0]?.definition ?? '', /category.*toll.*parts.*food.*fares.*fuel.*other/i)

  const migrationSql = readFileSync(
    new URL('../drizzle/0016_add_advance_fuel_category.sql', import.meta.url),
    'utf8',
  )
  for (let attempt = 0; attempt < 2; attempt += 1) {
    for (const chunk of migrationSql.split('--> statement-breakpoint')) {
      const statement = chunk.trim()
      if (statement !== '') await client.unsafe(statement)
    }
  }
  assert.equal(await migrationCount(client, schema), 17)
  const unchanged = (await client.unsafe(
    `SELECT "id", "category", "concept" FROM "advances"
      WHERE "trip_id" = 'trip-1' ORDER BY "position"`,
  )) as unknown as Array<{ id: string; category: string | null; concept: string }>
  assert.deepStrictEqual([...unchanged], rows.map((row) => ({ ...row })))
})
