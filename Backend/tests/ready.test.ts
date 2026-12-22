import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { createApp } from '../src/app.js'
import { installTestAuthEnv } from './support/auth.js'
import { createTestDatabase } from './support/testDatabase.js'
import { startTestServer } from './support/testServer.js'

installTestAuthEnv()

async function captureConsoleError<T>(
  action: (calls: unknown[][]) => Promise<T>,
): Promise<T> {
  const original = console.error
  const calls: unknown[][] = []
  console.error = (...args: unknown[]) => {
    calls.push(args)
  }
  try {
    return await action(calls)
  } finally {
    console.error = original
  }
}

test('GET /ready responde 200 ready con no-store cuando PostgreSQL responde', async (t: TestContext) => {
  const testDatabase = await createTestDatabase('test_ready')
  const server = await startTestServer(createApp(testDatabase.database))
  t.after(async () => {
    await server.close()
    await testDatabase.drop()
  })

  const response = await fetch(`${server.baseUrl}/ready`)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepStrictEqual(await response.json(), { status: 'ready' })

  const healthResponse = await fetch(`${server.baseUrl}/health`)
  assert.equal(healthResponse.status, 200)
  assert.deepStrictEqual(await healthResponse.json(), { status: 'ok' })
})

test('GET /ready responde 503 not ready y registra el fallo saneado sin filtrar el error ni la URL', async () => {
  const secretUrl = 'postgres://operador:super-secreta@db.interno:5432/gestion'
  const database = {
    execute: async () => {
      throw Object.assign(new Error(`connect failed for ${secretUrl}`), {
        name: 'DatabaseFailure',
        code: '08006',
        query: `select '${secretUrl}'`,
        parameters: [secretUrl],
        detail: secretUrl,
      })
    },
  } as unknown as Parameters<typeof createApp>[0]
  const server = await startTestServer(createApp(database))

  try {
    await captureConsoleError(async (calls) => {
      const response = await fetch(`${server.baseUrl}/ready`)
      assert.equal(response.status, 503)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      const text = await response.text()
      assert.deepStrictEqual(JSON.parse(text), { status: 'not ready' })
      assert.equal(text.includes(secretUrl), false)
      assert.equal(text.includes('super-secreta'), false)
      assert.equal(text.includes('db.interno'), false)

      assert.equal(calls.length, 1)
      const serialized = calls[0]?.[0]
      assert.equal(typeof serialized, 'string')
      const log = JSON.parse(serialized as string) as Record<string, unknown>
      assert.equal(log['level'], 'error')
      assert.equal(log['event'], 'readiness_failed')
      assert.equal(log['status'], 503)
      assert.deepStrictEqual(log['error'], { name: 'DatabaseFailure', code: '08006' })
      for (const forbidden of [
        secretUrl,
        'operador',
        'super-secreta',
        'db.interno',
        'connect failed',
        'select',
      ]) {
        assert.equal((serialized as string).includes(forbidden), false, `log leaked ${forbidden}`)
      }
    })
  } finally {
    await server.close()
  }
})

test('GET /ready responde 503 cuando la consulta supera READINESS_TIMEOUT_MS, la cancela y registra el fallo', async () => {
  const previous = process.env.READINESS_TIMEOUT_MS
  process.env.READINESS_TIMEOUT_MS = '25'
  let cancelled = false
  let signalReceived: AbortSignal | undefined
  let rejectPending: (reason?: unknown) => void = () => {}
  const pending = new Promise<never>((_resolve, reject) => {
    rejectPending = reject
  })
  const cancelError = Object.assign(new Error('canceling statement due to user request'), {
    name: 'PostgresError',
    code: '57014',
  })
  const pendingQuery = Object.assign(pending, {
    signal(signal: AbortSignal) {
      signalReceived = signal
      const cancel = () => {
        cancelled = true
        rejectPending(cancelError)
      }
      if (signal.aborted) {
        cancel()
      } else {
        signal.addEventListener('abort', cancel, { once: true })
      }
      return pendingQuery
    },
  })
  const fakeClient = Object.assign(function fakePostgresClient() {}, {
    unsafe: (query: string) => {
      assert.equal(query, 'select 1')
      return pendingQuery
    },
  })
  const database = {
    $client: fakeClient,
  } as unknown as Parameters<typeof createApp>[0]

  let app: ReturnType<typeof createApp>
  try {
    app = createApp(database)
  } finally {
    if (previous === undefined) {
      delete process.env.READINESS_TIMEOUT_MS
    } else {
      process.env.READINESS_TIMEOUT_MS = previous
    }
  }

  const server = await startTestServer(app)
  try {
    await captureConsoleError(async (calls) => {
      const startedAt = Date.now()
      const response = await fetch(`${server.baseUrl}/ready`)
      const elapsed = Date.now() - startedAt

      assert.equal(response.status, 503)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      assert.deepStrictEqual(await response.json(), { status: 'not ready' })
      assert.ok(elapsed >= 15, `timeout fired too early: ${elapsed}ms`)
      assert.ok(elapsed < 1500, `timeout was not bounded: ${elapsed}ms`)
      assert.equal(cancelled, true)
      assert.equal(signalReceived?.aborted, true)

      assert.equal(calls.length, 1)
      const serialized = calls[0]?.[0]
      assert.equal(typeof serialized, 'string')
      const log = JSON.parse(serialized as string) as Record<string, unknown>
      assert.equal(log['level'], 'error')
      assert.equal(log['event'], 'readiness_failed')
      assert.equal(log['status'], 503)
      assert.deepStrictEqual(log['error'], { name: 'TimeoutError', code: 'ETIMEDOUT' })
      assert.equal((serialized as string).includes('select 1'), false)
      assert.equal((serialized as string).includes('canceling'), false)
    })
  } finally {
    await server.close()
  }
})
