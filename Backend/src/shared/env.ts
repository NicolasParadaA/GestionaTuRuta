import { z } from 'zod'

const postgresUrlSchema = z
  .string({ error: 'DATABASE_URL is required' })
  .trim()
  .min(1, 'DATABASE_URL is required')
  .refine((value) => {
    try {
      const url = new URL(value)
      return url.protocol === 'postgres:' || url.protocol === 'postgresql:'
    } catch {
      return false
    }
  }, 'DATABASE_URL must be a PostgreSQL connection string')

export const DATABASE_SSL_MODES = [
  'disable',
  'prefer',
  'allow',
  'require',
  'verify-full',
] as const

export type DatabaseSslMode = (typeof DATABASE_SSL_MODES)[number]

const ALL_SSL_MODES = new Set<string>(DATABASE_SSL_MODES)

const OVERRIDE_LIMITS = {
  DB_POOL_MAX: { min: 1, max: 50, integer: true },
  DB_CONNECT_TIMEOUT_SECONDS: { min: 1, max: 300, integer: false },
  DB_IDLE_TIMEOUT_SECONDS: { min: 1, max: 3600, integer: false },
  DB_QUERY_TIMEOUT_SECONDS: { min: 1, max: 300, integer: false },
  DB_MAX_LIFETIME_SECONDS: { min: 1, max: 86400, integer: false },
} as const

export type NumericOverrideName = keyof typeof OVERRIDE_LIMITS

export interface DatabaseEnv {
  DATABASE_URL: string
  DATABASE_SSL_MODE: DatabaseSslMode | null
  DB_SSL_CA_PATH?: string
  DB_POOL_MAX?: number
  DB_CONNECT_TIMEOUT_SECONDS?: number
  DB_IDLE_TIMEOUT_SECONDS?: number
  DB_QUERY_TIMEOUT_SECONDS?: number
  DB_MAX_LIFETIME_SECONDS?: number
}

const parsedDatabaseEnvs = new WeakSet<object>()

/** True only for objects returned by `parseDatabaseEnv`, not raw process.env. */
export function isParsedDatabaseEnv(value: unknown): value is DatabaseEnv {
  return typeof value === 'object' && value !== null && parsedDatabaseEnvs.has(value)
}

function numericOverrideIssue(name: NumericOverrideName): string {
  const limits = OVERRIDE_LIMITS[name]
  const rangeDescription = limits.integer
    ? `an integer between ${limits.min} and ${limits.max}`
    : `a number between ${limits.min} and ${limits.max}`
  return `${name}: must be ${rangeDescription}`
}

/** Shared numeric override range/integer validation and error wording. */
export function validateNumericOverride(
  name: NumericOverrideName,
  value: number,
): string | undefined {
  const limits = OVERRIDE_LIMITS[name]
  if (
    !Number.isFinite(value) ||
    value < limits.min ||
    value > limits.max ||
    (limits.integer && !Number.isInteger(value))
  ) {
    return numericOverrideIssue(name)
  }
  return undefined
}

function sslModeValidationError(
  mode: string | null,
  nodeEnv: string | undefined,
): string | null {
  if (nodeEnv === 'production') {
    if (mode !== 'verify-full') {
      return 'sslmode must be "verify-full" in production'
    }
    return null
  }

  if (mode !== null && !ALL_SSL_MODES.has(mode)) {
    return `sslmode must be one of: ${DATABASE_SSL_MODES.join(', ')}`
  }

  return null
}

/**
 * Validates and resolves the explicit TLS mode encoded in the PostgreSQL URL.
 * Errors never include the URL or credentials.
 */
export function resolveDatabaseSslMode(
  databaseUrl: string,
  nodeEnv: string | undefined,
): DatabaseSslMode | null {
  let url: URL
  try {
    url = new URL(databaseUrl)
  } catch {
    throw new Error('DATABASE_URL must be a PostgreSQL connection string')
  }

  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error('DATABASE_URL must be a PostgreSQL connection string')
  }

  const rawMode = url.searchParams.get('sslmode')
  const mode = rawMode === null ? null : rawMode.trim().toLowerCase()
  const error = sslModeValidationError(mode, nodeEnv)

  if (error !== null) {
    throw new Error(error)
  }

  return mode as DatabaseSslMode | null
}

interface NumericOverrideResult {
  value?: number
  issue?: string
}

function readNumericOverride(
  env: NodeJS.ProcessEnv,
  name: NumericOverrideName,
): NumericOverrideResult {
  const raw: unknown = (env as Record<string, unknown>)[name]
  if (raw === undefined) return {}

  const limits = OVERRIDE_LIMITS[name]
  const invalidIssue = numericOverrideIssue(name)

  const text =
    typeof raw === 'string'
      ? raw.trim()
      : typeof raw === 'number' && Number.isFinite(raw)
        ? String(raw)
        : ''

  const pattern = limits.integer ? /^\d+$/ : /^\d+(?:\.\d+)?$/
  if (!pattern.test(text)) return { issue: invalidIssue }

  const value = Number(text)
  const issue = validateNumericOverride(name, value)
  if (issue !== undefined) return { issue }

  return { value }
}

/** Parses and validates the database environment without exposing the URL in errors. */
export function parseDatabaseEnv(env: NodeJS.ProcessEnv): DatabaseEnv {
  const issues: string[] = []
  const urlResult = postgresUrlSchema.safeParse(env.DATABASE_URL)
  let databaseUrl: string | null = null
  let sslMode: DatabaseSslMode | null = null

  if (!urlResult.success) {
    for (const issue of urlResult.error.issues) {
      issues.push(`${issue.path.join('.') || 'env'}: ${issue.message}`)
    }
  } else {
    databaseUrl = urlResult.data
    try {
      sslMode = resolveDatabaseSslMode(databaseUrl, env.NODE_ENV)
    } catch (error) {
      issues.push(
        `DATABASE_URL: ${error instanceof Error ? error.message : 'invalid DATABASE_URL'}`,
      )
    }
  }

  const numericValues: Partial<Record<NumericOverrideName, number>> = {}
  for (const name of Object.keys(OVERRIDE_LIMITS) as NumericOverrideName[]) {
    const result = readNumericOverride(env, name)
    if (result.issue !== undefined) {
      issues.push(result.issue)
    } else if (result.value !== undefined) {
      numericValues[name] = result.value
    }
  }

  let caPath: string | undefined
  const rawCaPath: unknown = (env as Record<string, unknown>).DB_SSL_CA_PATH
  if (rawCaPath !== undefined) {
    if (typeof rawCaPath !== 'string' || rawCaPath.trim() === '') {
      issues.push('DB_SSL_CA_PATH: must be a non-empty file path')
    } else {
      caPath = rawCaPath.trim()
      if (sslMode !== null && sslMode !== 'verify-full') {
        issues.push('DB_SSL_CA_PATH: requires sslmode=verify-full')
      }
    }
  }

  if (issues.length > 0 || databaseUrl === null) {
    throw new Error(`Invalid database environment: ${issues.join('; ')}`)
  }

  const parsed: DatabaseEnv = {
    DATABASE_URL: databaseUrl,
    DATABASE_SSL_MODE: sslMode,
    ...(caPath === undefined ? {} : { DB_SSL_CA_PATH: caPath }),
    ...numericValues,
  }
  parsedDatabaseEnvs.add(parsed)
  return parsed
}
