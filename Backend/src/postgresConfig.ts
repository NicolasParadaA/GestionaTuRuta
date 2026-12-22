import postgres, { type Notice, type Options as PostgresOptions } from 'postgres'
import {
  parseDatabaseEnv,
  type DatabaseEnv,
  type DatabaseSslMode,
} from './env.js'

export const DEFAULT_DATABASE_CLIENT_OPTIONS = {
  prepare: false,
  max: 5,
  connect_timeout: 10,
  idle_timeout: 30,
  query_timeout: 15,
  max_lifetime: 600,
  keep_alive: 60,
} as const

export interface PostgresClientOverrides {
  max?: number | undefined
  onnotice?: false | ((notice: Notice) => void) | undefined
  ssl?: DatabaseSslMode | false | undefined
  query_timeout?: number | undefined
}

function isParsedDatabaseEnv(env: NodeJS.ProcessEnv | DatabaseEnv): env is DatabaseEnv {
  const candidate = env as Partial<DatabaseEnv>
  return (
    Object.prototype.hasOwnProperty.call(env, 'DATABASE_SSL_MODE') &&
    (candidate.DATABASE_SSL_MODE === null ||
      typeof candidate.DATABASE_SSL_MODE === 'string')
  )
}

function toPostgresSsl(mode: DatabaseSslMode | null): PostgresOptions['ssl'] {
  if (mode === null || mode === 'disable') return false
  return mode
}

/** Builds explicit, bounded driver options from the validated database environment. */
export function createPostgresOptions(
  env: NodeJS.ProcessEnv | DatabaseEnv,
  overrides: PostgresClientOverrides = {},
): PostgresOptions {
  const parsed = isParsedDatabaseEnv(env) ? env : parseDatabaseEnv(env)
  const max = overrides.max ?? parsed.DB_POOL_MAX ?? DEFAULT_DATABASE_CLIENT_OPTIONS.max

  if (!Number.isInteger(max) || max < 1 || max > 50) {
    throw new Error('DB_POOL_MAX: must be an integer between 1 and 50')
  }

  const options: PostgresOptions = {
    prepare: DEFAULT_DATABASE_CLIENT_OPTIONS.prepare,
    max,
    connect_timeout:
      parsed.DB_CONNECT_TIMEOUT_SECONDS ?? DEFAULT_DATABASE_CLIENT_OPTIONS.connect_timeout,
    idle_timeout:
      parsed.DB_IDLE_TIMEOUT_SECONDS ?? DEFAULT_DATABASE_CLIENT_OPTIONS.idle_timeout,
    query_timeout:
      overrides.query_timeout ??
      parsed.DB_QUERY_TIMEOUT_SECONDS ??
      DEFAULT_DATABASE_CLIENT_OPTIONS.query_timeout,
    max_lifetime:
      parsed.DB_MAX_LIFETIME_SECONDS ?? DEFAULT_DATABASE_CLIENT_OPTIONS.max_lifetime,
    keep_alive: DEFAULT_DATABASE_CLIENT_OPTIONS.keep_alive,
    ssl: overrides.ssl !== undefined ? overrides.ssl : toPostgresSsl(parsed.DATABASE_SSL_MODE),
  }

  if (overrides.onnotice !== undefined) {
    options.onnotice = overrides.onnotice
  }

  return options
}

/** Creates a PostgreSQL client using the shared bounded options and explicit TLS mode. */
export function createDatabaseClient(
  env: NodeJS.ProcessEnv | DatabaseEnv,
  overrides: PostgresClientOverrides = {},
): postgres.Sql {
  const parsed = isParsedDatabaseEnv(env) ? env : parseDatabaseEnv(env)
  return postgres(parsed.DATABASE_URL, createPostgresOptions(parsed, overrides))
}
