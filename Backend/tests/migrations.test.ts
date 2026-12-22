import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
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
  assert.ok(firstCount >= 6)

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
