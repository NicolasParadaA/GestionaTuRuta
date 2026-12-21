import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import type postgres from 'postgres'
import { parseDatabaseEnv } from '../env.js'
import { loadLocalEnv } from '../loadEnv.js'
import { createDatabaseClient } from '../postgresConfig.js'

export const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle/', import.meta.url))

/** Applies the Drizzle SQL migrations using its tracking table, safely repeatable. */
export async function runMigrations(
  client: postgres.Sql,
  migrationsFolder = MIGRATIONS_FOLDER,
  migrationsSchema?: string,
): Promise<void> {
  await migrate(drizzle(client), {
    migrationsFolder,
    ...(migrationsSchema === undefined ? {} : { migrationsSchema }),
  })
}

async function main(): Promise<void> {
  loadLocalEnv()
  const databaseEnv = parseDatabaseEnv(process.env)
  const client = createDatabaseClient(databaseEnv, { max: 1, onnotice: () => {} })

  try {
    await runMigrations(client)
    console.info('[db] migrations applied')
  } finally {
    await client.end({ timeout: 5 })
  }
}

main().catch((error: unknown) => {
  console.error('[db] migration failed:', error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
