const SAFE_ERROR_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/
const SAFE_CONSTRAINT_PATTERN = /^[A-Za-z_][A-Za-z0-9_.$-]{0,127}$/

/**
 * Explicit allowlist of known Node.js/network and PostgreSQL SQLSTATE codes that
 * are useful in production logs without ever serialising raw driver errors.
 */
const ALLOWLISTED_ERROR_CODES = new Set([
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '08007',
  '08P01',
  '22000',
  '22001',
  '22003',
  '22P02',
  '23502',
  '23503',
  '23505',
  '23514',
  '25006',
  '25P02',
  '28000',
  '28P01',
  '3D000',
  '40001',
  '40P01',
  '42501',
  '42601',
  '42703',
  '42P01',
  '53200',
  '53300',
  '53400',
  '55P03',
  '57014',
  '57P01',
  '57P02',
  '57P03',
  'EADDRINUSE',
  'EADDRNOTAVAIL',
  'EAI_AGAIN',
  'ECONNABORTED',
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EPIPE',
  'ERR_HTTP_HEADERS_SENT',
  'ERR_INVALID_STATE',
  'ERR_SERVER_NOT_RUNNING',
  'ETIMEDOUT',
])

interface ErrorCauseSummary {
  name?: string
  code?: string
}

interface ErrorSummary {
  name?: string
  code?: string
  constraint?: string
  cause?: ErrorCauseSummary
}

export interface UnhandledRequestErrorLogInput {
  requestId: string
  method: string
  route?: string | undefined
  status: number
  error: unknown
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

function readSafeString(
  record: Record<string, unknown>,
  field: string,
  pattern: RegExp,
): string | undefined {
  const value = record[field]
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return pattern.test(trimmed) ? trimmed : undefined
}

function readAllowlistedCode(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return ALLOWLISTED_ERROR_CODES.has(trimmed) ? trimmed : undefined
}

function summarizeCause(value: unknown): ErrorCauseSummary | undefined {
  const record = asRecord(value)
  if (record === null) return undefined

  const summary: ErrorCauseSummary = {}
  const name = readSafeString(record, 'name', SAFE_ERROR_NAME_PATTERN)
  if (name !== undefined) summary.name = name
  const code = readAllowlistedCode(record['code'])
  if (code !== undefined) summary.code = code

  return summary.name === undefined && summary.code === undefined ? undefined : summary
}

/**
 * Builds an allowlisted summary: name, allowlisted code, constraint name and
 * cause name/code only. Messages, stacks, queries, parameters and other driver
 * fields are intentionally dropped.
 */
function summarizeError(error: unknown): ErrorSummary {
  const record = asRecord(error)
  if (record === null) return {}

  const summary: ErrorSummary = {}
  const name = readSafeString(record, 'name', SAFE_ERROR_NAME_PATTERN)
  if (name !== undefined) summary.name = name
  const code = readAllowlistedCode(record['code'])
  if (code !== undefined) summary.code = code

  const constraint =
    readSafeString(record, 'constraint', SAFE_CONSTRAINT_PATTERN) ??
    readSafeString(record, 'constraint_name', SAFE_CONSTRAINT_PATTERN)
  if (constraint !== undefined) summary.constraint = constraint

  const cause = summarizeCause(record['cause'])
  if (cause !== undefined) summary.cause = cause

  return summary
}

/** Emits one structured JSON line for an unhandled request error. */
export function logUnhandledRequestError(input: UnhandledRequestErrorLogInput): void {
  const entry: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level: 'error',
    requestId: input.requestId,
    method: input.method,
  }

  if (input.route !== undefined) entry['route'] = input.route
  entry['status'] = input.status
  entry['error'] = summarizeError(input.error)

  console.error(JSON.stringify(entry))
}

export interface ReadinessFailureLogInput {
  error: unknown
}

/** Emits one structured, allowlisted JSON line for a failed readiness probe. */
export function logReadinessFailure(input: ReadinessFailureLogInput): void {
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: 'error',
      event: 'readiness_failed',
      status: 503,
      error: summarizeError(input.error),
    }),
  )
}
