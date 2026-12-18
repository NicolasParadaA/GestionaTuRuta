import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { parseDatabaseEnv } from '../../src/env.js'
import { loadLocalEnv } from '../../src/loadEnv.js'

const MIGRATION_URL = new URL('../../drizzle/0000_create_trips.sql', import.meta.url)

export interface TestDatabase {
  readonly database: PostgresJsDatabase
  drop(): Promise<void>
}

/** Creates an isolated PostgreSQL schema with the trips migration applied. */
export async function createTestDatabase(prefix: string): Promise<TestDatabase> {
  loadLocalEnv()
  const { DATABASE_URL } = parseDatabaseEnv(process.env)

  const schema = `${prefix}_${randomUUID().replaceAll('-', '')}`
  const client = postgres(DATABASE_URL, { max: 1, prepare: false, onnotice: () => {} })

  try {
    await client.unsafe(`CREATE SCHEMA "${schema}"`)
    await client.unsafe(`SET search_path TO "${schema}"`)

    const migrationSql = await readFile(MIGRATION_URL, 'utf8')
    await client.unsafe(migrationSql)
  } catch (error) {
    try {
      await client.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    } finally {
      await client.end({ timeout: 5 })
    }
    throw error
  }

  return {
    database: drizzle(client),
    async drop() {
      try {
        await client.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
      } finally {
        await client.end({ timeout: 5 })
      }
    },
  }
}
