import { randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { parseDatabaseEnv } from '../../src/env.js'
import { loadLocalEnv } from '../../src/loadEnv.js'
import { createDatabaseClient } from '../../src/postgresConfig.js'

const MIGRATIONS_DIR = new URL('../../drizzle/', import.meta.url)

async function readMigrationStatements(): Promise<string[]> {
  const fileNames = (await readdir(MIGRATIONS_DIR)).filter((name) => name.endsWith('.sql')).sort()
  const statements: string[] = []

  for (const fileName of fileNames) {
    const sql = await readFile(new URL(fileName, MIGRATIONS_DIR), 'utf8')
    for (const chunk of sql.split('--> statement-breakpoint')) {
      const statement = chunk.trim()
      if (statement !== '') statements.push(statement)
    }
  }

  return statements
}

export interface TestDatabase {
  readonly database: PostgresJsDatabase
  drop(): Promise<void>
}

/** Creates an isolated PostgreSQL schema with all SQL migrations applied. */
export async function createTestDatabase(prefix: string): Promise<TestDatabase> {
  loadLocalEnv()
  const databaseEnv = parseDatabaseEnv({ ...process.env, NODE_ENV: 'test' })

  const schema = `${prefix}_${randomUUID().replaceAll('-', '')}`
  const client = createDatabaseClient(databaseEnv, { max: 1, onnotice: () => {} })

  try {
    await client.unsafe(`CREATE SCHEMA "${schema}"`)
    await client.unsafe(`SET search_path TO "${schema}"`)

    for (const statement of await readMigrationStatements()) {
      await client.unsafe(statement)
    }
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
