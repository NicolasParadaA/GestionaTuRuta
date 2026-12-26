import { randomUUID } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { getTableName } from 'drizzle-orm'
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { parseDatabaseEnv } from '../../src/shared/env.js'
import { loadLocalEnv } from '../../src/shared/loadEnv.js'
import { createDatabaseClient } from '../../src/shared/postgresConfig.js'
import { seedDefaultTestUser } from './auth.js'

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

type DatabaseOperation = 'select' | 'insert' | 'update' | 'delete' | 'transaction'

export interface DatabaseQueryContext {
  operation: DatabaseOperation
  tableName?: string | undefined
}

export type DatabaseQueryHandler = (
  context: DatabaseQueryContext,
) => unknown | undefined

function tableNameOf(table: unknown): string | undefined {
  try {
    return getTableName(table as never)
  } catch {
    return undefined
  }
}

function isAuthTable(table: unknown): boolean {
  const name = tableNameOf(table)
  return name !== undefined && (name.startsWith('auth_') || name === '__drizzle_migrations')
}

/**
 * Test-only Drizzle proxy: auth table queries always reach the real database so
 * Better Auth sessions keep working, while non-auth operations can be failed or
 * counted to simulate fleet repository failures.
 */
export interface TestDatabaseProxyControl {
  /** While false, queries pass through untouched (e.g. to log in before simulating failures). */
  armed: boolean
}

/**
 * Test-only Drizzle proxy: auth table queries always reach the real database so
 * Better Auth sessions keep working, while non-auth operations can be failed or
 * counted to simulate fleet repository failures.
 */
export function createTestDatabaseProxy(
  realDatabase: PostgresJsDatabase,
  handler: DatabaseQueryHandler,
  control?: TestDatabaseProxyControl,
): PostgresJsDatabase {
  const maybeError = (context: DatabaseQueryContext): unknown | undefined =>
    control !== undefined && !control.armed ? undefined : handler(context)

  return new Proxy(realDatabase, {
    get(target, prop, receiver) {
      if (prop === 'select') {
        return (...args: unknown[]) => {
          const builder = (target.select as (...selectArgs: unknown[]) => object)(...args)
          return new Proxy(builder, {
            get(builderTarget, builderProp) {
              if (builderProp === 'from') {
                return (table: unknown) => {
                  if (!isAuthTable(table)) {
                    const error = maybeError({
                      operation: 'select',
                      ...(tableNameOf(table) === undefined
                        ? {}
                        : { tableName: tableNameOf(table) }),
                    })
                    if (error !== undefined) throw error
                  }
                  return (builderTarget as { from: (value: unknown) => unknown }).from(table)
                }
              }
              const value = Reflect.get(builderTarget, builderProp, builderTarget)
              return typeof value === 'function' ? value.bind(builderTarget) : value
            },
          })
        }
      }

      if (prop === 'insert' || prop === 'update' || prop === 'delete') {
        return (table: unknown, ...rest: unknown[]) => {
          if (!isAuthTable(table)) {
            const error = maybeError({
              operation: prop,
              ...(tableNameOf(table) === undefined
                ? {}
                : { tableName: tableNameOf(table) }),
            })
            if (error !== undefined) throw error
          }
          const method = (target as unknown as Record<string, (...args: unknown[]) => unknown>)[prop]
          return method.bind(target)(table, ...rest)
        }
      }

      if (prop === 'transaction') {
        return (callback: unknown, ...rest: unknown[]) => {
          const error = maybeError({ operation: 'transaction' })
          if (error !== undefined) return Promise.reject(error)
          return (target.transaction as (...args: unknown[]) => unknown)(callback, ...rest)
        }
      }

      const value = Reflect.get(target, prop, receiver)
      return typeof value === 'function' ? value.bind(target) : value
    },
  })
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

  const database = drizzle(client)
  try {
    await seedDefaultTestUser(database)
  } catch (error) {
    try {
      await client.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
    } finally {
      await client.end({ timeout: 5 })
    }
    throw error
  }

  return {
    database,
    async drop() {
      try {
        await client.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
      } finally {
        await client.end({ timeout: 5 })
      }
    },
  }
}
