import { fileURLToPath, pathToFileURL } from 'node:url'
import { readMigrationFiles, type MigrationMeta } from 'drizzle-orm/migrator'
import type postgres from 'postgres'
import { parseDatabaseEnv } from '../env.js'
import { loadLocalEnv } from '../loadEnv.js'
import { createDatabaseClient } from '../postgresConfig.js'

export const MIGRATIONS_FOLDER = fileURLToPath(new URL('../../drizzle/', import.meta.url))

const MIGRATIONS_TABLE = '__drizzle_migrations'
const DEFAULT_MIGRATIONS_SCHEMA = 'drizzle'

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`
}

function isConcurrentStatement(statement: string): boolean {
  const withoutLineComments = statement.replace(/--[^\n]*/g, '')
  return /\b(?:CREATE(?:\s+UNIQUE)?\s+INDEX|DROP\s+INDEX|REINDEX)\s+CONCURRENTLY\b/i.test(
    withoutLineComments,
  )
}

function hasConcurrentStatement(migration: MigrationMeta): boolean {
  return migration.sql.some((statement) => isConcurrentStatement(statement))
}

/**
 * Applies the Drizzle SQL migrations using its tracking table, safely repeatable.
 *
 * Ordinary migrations keep Drizzle's transactional batching. Migrations containing
 * `CONCURRENTLY` statements run outside a transaction (PostgreSQL forbids them inside
 * one) and are recorded only after every statement succeeds, so a partial failure is
 * retried on the next run.
 */
export async function runMigrations(
  client: postgres.Sql,
  migrationsFolder = MIGRATIONS_FOLDER,
  migrationsSchema = DEFAULT_MIGRATIONS_SCHEMA,
): Promise<void> {
  const migrations = readMigrationFiles({ migrationsFolder })
  const schema = quoteIdentifier(migrationsSchema)
  const table = `${schema}.${quoteIdentifier(MIGRATIONS_TABLE)}`

  await client.unsafe(`CREATE SCHEMA IF NOT EXISTS ${schema}`)
  await client.unsafe(`
    CREATE TABLE IF NOT EXISTS ${table} (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    )
  `)

  const appliedRows = await client.unsafe(
    `select id, hash, created_at from ${table} order by created_at desc limit 1`,
  )
  const lastApplied = appliedRows[0]
  const lastAppliedAt = lastApplied === undefined ? undefined : Number(lastApplied.created_at)

  const pending = migrations.filter(
    (migration) => lastAppliedAt === undefined || lastAppliedAt < migration.folderMillis,
  )

  const insertTracking = async (
    executor: Pick<postgres.Sql, 'unsafe'>,
    migration: MigrationMeta,
  ): Promise<void> => {
    await executor.unsafe(
      `insert into ${table} ("hash", "created_at") values($1, $2)`,
      [migration.hash, migration.folderMillis],
    )
  }

  const executeStatements = async (
    executor: Pick<postgres.Sql, 'unsafe'>,
    migration: MigrationMeta,
  ): Promise<void> => {
    for (const statement of migration.sql) {
      const trimmed = statement.trim()
      if (trimmed !== '') await executor.unsafe(trimmed)
    }
  }

  let transactionalBatch: MigrationMeta[] = []
  const flushTransactionalBatch = async (): Promise<void> => {
    if (transactionalBatch.length === 0) return
    const batch = transactionalBatch
    transactionalBatch = []
    await client.begin(async (tx) => {
      for (const migration of batch) {
        await executeStatements(tx, migration)
        await insertTracking(tx, migration)
      }
    })
  }

  for (const migration of pending) {
    if (!hasConcurrentStatement(migration)) {
      transactionalBatch.push(migration)
      continue
    }

    await flushTransactionalBatch()
    await executeStatements(client, migration)
    await insertTracking(client, migration)
  }

  await flushTransactionalBatch()
}

async function main(): Promise<void> {
  loadLocalEnv()
  const databaseEnv = parseDatabaseEnv(process.env)
  const client = createDatabaseClient(databaseEnv, {
    max: 1,
    query_timeout: 0,
    onnotice: () => {},
  })

  try {
    await runMigrations(client)
    console.info('[db] migrations applied')
  } finally {
    await client.end({ timeout: 5 })
  }
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href

if (isMain) {
  main().catch((error: unknown) => {
    console.error('[db] migration failed:', error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  })
}
