import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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
  assert.ok(firstCount >= 8)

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
