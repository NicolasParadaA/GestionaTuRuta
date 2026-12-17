import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { parseDatabaseEnv } from './env.js'
import { loadLocalEnv } from './loadEnv.js'

loadLocalEnv()

const { DATABASE_URL } = parseDatabaseEnv(process.env)

/** Driver client; reuse it for the lifetime of the process. */
export const client = postgres(DATABASE_URL, { prepare: false })

/** Drizzle query builder bound to the Supabase PostgreSQL database. */
export const db = drizzle(client)
