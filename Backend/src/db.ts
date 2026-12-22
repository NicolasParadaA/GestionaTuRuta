import { drizzle } from 'drizzle-orm/postgres-js'
import { parseDatabaseEnv } from './env.js'
import { loadLocalEnv } from './loadEnv.js'
import { createDatabaseClient } from './postgresConfig.js'

loadLocalEnv()

const databaseEnv = parseDatabaseEnv(process.env)

/** Driver client; reuse it for the lifetime of the process. */
export const client = createDatabaseClient(databaseEnv)

/** Drizzle query builder bound to the Supabase PostgreSQL database. */
export const db = drizzle(client)
