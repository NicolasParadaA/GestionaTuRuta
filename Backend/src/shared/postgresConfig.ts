import { readFileSync } from 'node:fs'
import postgres, { type Notice, type Options as PostgresOptions } from 'postgres'
import {
  isParsedDatabaseEnv,
  parseDatabaseEnv,
  validateNumericOverride,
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

function toPostgresSsl(
  mode: DatabaseSslMode | null,
  caPath: string | undefined,
): PostgresOptions['ssl'] {
  if (mode === null || mode === 'disable') return false
  if (mode === 'verify-full' && caPath !== undefined) {
    let ca: string
    try {
      ca = readFileSync(caPath, 'utf8')
    } catch {
      throw new Error('DB_SSL_CA_PATH: could not read CA certificate file')
    }
    if (ca.trim() === '') {
      throw new Error('DB_SSL_CA_PATH: CA certificate file is empty')
    }
    return { ca, rejectUnauthorized: true } as PostgresOptions['ssl']
  }
  return mode
}

/** Builds explicit, bounded driver options from the validated database environment. */
export function createPostgresOptions(
  env: NodeJS.ProcessEnv | DatabaseEnv,
  overrides: PostgresClientOverrides = {},
): PostgresOptions {
  const parsed = isParsedDatabaseEnv(env) ? env : parseDatabaseEnv(env)
  const max = overrides.max ?? parsed.DB_POOL_MAX ?? DEFAULT_DATABASE_CLIENT_OPTIONS.max
  const maxIssue = validateNumericOverride('DB_POOL_MAX', max)
  if (maxIssue !== undefined) {
    throw new Error(maxIssue)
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
    ssl:
      overrides.ssl !== undefined
        ? overrides.ssl
        : toPostgresSsl(parsed.DATABASE_SSL_MODE, parsed.DB_SSL_CA_PATH),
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
