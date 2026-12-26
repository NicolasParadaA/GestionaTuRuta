import type { RequestHandler } from 'express'
import { sql } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { logReadinessFailure } from './logging.js'

/** Body of `GET /health`. */
interface HealthResponse {
  status: 'ok'
}

/** Body of `GET /ready`. */
interface ReadinessResponse {
  status: 'ready' | 'not ready'
}

const HEALTH_BODY: HealthResponse = { status: 'ok' }

const READY_BODY: ReadinessResponse = { status: 'ready' }

const NOT_READY_BODY: ReadinessResponse = { status: 'not ready' }

interface ReadinessPendingQuery extends PromiseLike<unknown> {
  signal?(signal: AbortSignal | null | undefined): unknown
  cancel?(): Promise<void>
}

interface ReadinessQueryClient {
  unsafe(query: string): ReadinessPendingQuery
}

function isReadinessQueryClient(value: unknown): value is ReadinessQueryClient {
  return (
    (typeof value === 'object' || typeof value === 'function') &&
    value !== null &&
    typeof (value as { unsafe?: unknown }).unsafe === 'function'
  )
}

/** Resolves Drizzle's underlying postgres.js client so the probe query can be cancelled. */
function resolveReadinessClient(database: PostgresJsDatabase): ReadinessQueryClient | null {
  const candidate = database as unknown as {
    $client?: unknown
    _?: { session?: { client?: unknown } }
  }
  if (isReadinessQueryClient(candidate.$client)) return candidate.$client
  const sessionClient = candidate._?.session?.client
  if (isReadinessQueryClient(sessionClient)) return sessionClient
  return null
}

async function executeReadinessQuery(
  database: PostgresJsDatabase,
  signal: AbortSignal,
): Promise<void> {
  const client = resolveReadinessClient(database)
  if (client !== null) {
    const query = client.unsafe('select 1')
    if (typeof query.signal === 'function') {
      query.signal(signal)
    } else if (typeof query.cancel === 'function') {
      const cancelQuery = query.cancel
      const cancel = () => {
        void cancelQuery.call(query).catch(() => undefined)
      }
      if (signal.aborted) {
        cancel()
      } else {
        signal.addEventListener('abort', cancel, { once: true })
      }
      try {
        await query
      } finally {
        signal.removeEventListener('abort', cancel)
      }
      return
    }
    await query
    return
  }
  await database.execute(sql`select 1`)
}

function createReadinessTimeoutError(): Error {
  return Object.assign(new Error('Readiness probe timed out'), {
    name: 'TimeoutError',
    code: 'ETIMEDOUT',
  })
}

/** Runs `select 1` with a bounded timeout and cancels it; failures report not ready. */
async function checkDatabaseReady(
  database: PostgresJsDatabase,
  timeoutMs: number,
): Promise<boolean> {
  const controller = new AbortController()
  let timedOut = false
  let timer: NodeJS.Timeout | undefined

  const queryResult = executeReadinessQuery(database, controller.signal).then(
    () => true,
    (error: unknown) => {
      if (!timedOut) {
        logReadinessFailure({ error })
      }
      return false
    },
  )

  const timeout = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true
      logReadinessFailure({ error: createReadinessTimeoutError() })
      controller.abort()
      resolve(false)
    }, timeoutMs)
    timer.unref?.()
  })

  try {
    return await Promise.race([queryResult, timeout])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

/** Health endpoint handler reporting that the HTTP process is alive. */
export function createHealthHandler(): RequestHandler {
  return (_req, res) => {
    res.status(200).json(HEALTH_BODY)
  }
}

/** Readiness endpoint handler that probes the database before reporting ready. */
export function createReadinessHandler(
  database: PostgresJsDatabase,
  timeoutMs: number,
): RequestHandler {
  return async (_req, res) => {
    const ready = await checkDatabaseReady(database, timeoutMs)
    if (ready) {
      res.status(200).json(READY_BODY)
      return
    }
    res.status(503).json(NOT_READY_BODY)
  }
}
