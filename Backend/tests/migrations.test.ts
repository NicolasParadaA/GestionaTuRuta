import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { sql } from 'drizzle-orm'
import type postgres from 'postgres'
import { parseDatabaseEnv } from '../src/env.js'
import { loadLocalEnv } from '../src/loadEnv.js'
import { createDatabaseClient } from '../src/postgresConfig.js'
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
  assert.ok(firstCount >= 9)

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

  const expectedIndexes = [
    'expenses_trip_id_position_idx',
    'fuel_loads_trip_id_position_idx',
    'advances_trip_id_position_idx',
    'expenses_position_idx',
    'trips_user_id_idx',
    'expenses_user_id_idx',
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

test('la migración 0008 falla de forma segura con filas existentes y luego aplica en tablas vacías', async (t: TestContext) => {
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
  const legacyEntries = journal.entries.filter((entry) => entry.idx < 8)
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
  assert.equal(await migrationCount(client, schema), 8)

  const userIdColumn = async (table: string): Promise<unknown[]> => [
    ...((await client.unsafe(
      `SELECT column_name FROM information_schema.columns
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
  const assertOwnershipMigrationFails = async (): Promise<void> => {
    await assert.rejects(
      () => runMigrations(client, undefined, schema),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(
          error.message,
          /0008_add_user_ownership requires empty "trips" and "expenses" tables/,
        )
        return true
      },
    )
    assert.equal(await migrationCount(client, schema), 8)
  }

  await client.unsafe(
    `INSERT INTO "trips" ("id", "updated_at", "date", "guide", "origin", "destination", "product", "departure", "arrival", "notes")
     VALUES ('legacy-trip', '2026-01-01T00:00:00.000Z', '', '', '', '', '', '', '', '')`,
  )
  await assertOwnershipMigrationFails()
  assert.equal(await rowCount('trips'), 1)
  assert.deepStrictEqual(await userIdColumn('trips'), [])
  assert.deepStrictEqual(await userIdColumn('expenses'), [])

  await client.unsafe(`DELETE FROM "trips"`)
  await client.unsafe(
    `INSERT INTO "expenses" ("id", "trip_id", "position", "date", "concept", "amount", "category", "needs_review")
     VALUES ('legacy-expense', NULL, 0, '', '', NULL, 'other', false)`,
  )
  await assertOwnershipMigrationFails()
  assert.equal(await rowCount('expenses'), 1)
  assert.deepStrictEqual(await userIdColumn('trips'), [])
  assert.deepStrictEqual(await userIdColumn('expenses'), [])

  await client.unsafe(`DELETE FROM "expenses"`)
  await runMigrations(client, undefined, schema)
  assert.equal(await migrationCount(client, schema), 9)
  assert.equal((await userIdColumn('trips')).length, 1)
  assert.equal((await userIdColumn('expenses')).length, 1)
})
