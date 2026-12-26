import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { TripNotFoundError } from '../src/features/fletes/domainErrors.js'
import { createApp } from '../src/app.js'
import { installTestAuthEnv, installTestSession } from './support/auth.js'
import { createTestDatabase, createTestDatabaseProxy } from './support/testDatabase.js'
import { startTestServer } from './support/testServer.js'

installTestAuthEnv()

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

async function setupApi(t: TestContext): Promise<string> {
  const testDatabase = await createTestDatabase('test_observability')
  const server = await startTestServer(createApp(testDatabase.database))
  await installTestSession(t, server.baseUrl)

  t.after(async () => {
    await server.close()
    await testDatabase.drop()
  })

  return server.baseUrl
}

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

function assertApiHeaders(response: Response, expectedRequestId?: string): string {
  const requestId = response.headers.get('x-request-id')
  assert.match(requestId ?? '', UUID_PATTERN)
  if (expectedRequestId !== undefined) assert.equal(requestId, expectedRequestId)
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.get('access-control-allow-origin'), null)
  return requestId
}

test('las respuestas de API incluyen request id único, nosniff y no-store sin CORS wildcard', async (t) => {
  const baseUrl = await setupApi(t)

  const health = await fetch(`${baseUrl}/health`)
  assert.equal(health.status, 200)
  const healthRequestId = assertApiHeaders(health)

  const ready = await fetch(`${baseUrl}/ready`)
  assert.equal(ready.status, 200)
  const readyRequestId = assertApiHeaders(ready)
  assert.notEqual(readyRequestId, healthRequestId)

  const trips = await fetch(`${baseUrl}/trips`)
  assert.equal(trips.status, 200)
  assertApiHeaders(trips)

  const missing = await fetch(`${baseUrl}/no-existe`)
  assert.equal(missing.status, 404)
  assertApiHeaders(missing)
})

test('un error no manejado se registra como JSON estructurado allowlisted sin filtrar secretos', async (t) => {
  const secretUrl = 'postgres://operador:super-secreta@db.interno:5432/gestion?sslmode=require'
  const privateNote = 'nota-privada-PII'
  const cause = Object.assign(
    new Error(`cause failed for ${secretUrl} ${privateNote}`),
    {
      name: 'CauseError',
      code: 'SECRET_CAUSE_CODE',
      stack: `CauseError: ${secretUrl}\n    at private.ts:1:1`,
    },
  )
  const thrown = Object.assign(
    new Error(`unhandled request with ${secretUrl} and ${privateNote}`),
    {
      name: 'DatabaseFailure',
      code: '23505',
      constraint_name: 'trips_pkey',
      query: `select '${privateNote}'`,
      parameters: [secretUrl, privateNote],
      detail: privateNote,
      stack: `DatabaseFailure: ${secretUrl}\n    at repository.ts:2:2`,
      cause,
    },
  )

  const testDatabase = await createTestDatabase('test_observability_errors')
  t.after(async () => {
    await testDatabase.drop()
  })
  const control = { armed: false }
  const database = createTestDatabaseProxy(testDatabase.database, () => thrown, control)
  const server = await startTestServer(createApp(database))
  await installTestSession(t, server.baseUrl)
  control.armed = true

  try {
    await captureConsoleError(async (calls) => {
      const response = await fetch(`${server.baseUrl}/trips`)
      assert.equal(response.status, 500)
      assert.deepStrictEqual(await response.json(), {
        error: { message: 'Internal Server Error' },
      })
      const requestId = assertApiHeaders(response)

      assert.equal(calls.length, 1)
      const call = calls[0]
      assert.ok(call !== undefined)
      assert.equal(call.length, 1)
      assert.equal(typeof call[0], 'string')

      const serialized = call[0] as string
      const log = JSON.parse(serialized) as Record<string, unknown>
      assert.equal(typeof log['timestamp'], 'string')
      assert.equal(Number.isNaN(Date.parse(log['timestamp'] as string)), false)
      assert.equal(log['level'], 'error')
      assert.equal(log['requestId'], requestId)
      assert.equal(log['method'], 'GET')
      assert.equal(log['route'], '/trips')
      assert.equal(log['status'], 500)
      assert.deepStrictEqual(log['error'], {
        name: 'DatabaseFailure',
        code: '23505',
        constraint: 'trips_pkey',
        cause: { name: 'CauseError' },
      })

      assert.equal(serialized.includes('super-secreta'), false)
      assert.equal(serialized.includes('db.interno'), false)
      assert.equal(serialized.includes(privateNote), false)
      assert.equal(serialized.includes('select'), false)
      assert.equal(serialized.includes('repository.ts'), false)
      assert.equal(serialized.includes('private.ts'), false)
      assert.equal(serialized.includes('unhandled request'), false)
    })
  } finally {
    await server.close()
  }
})

test('los errores de dominio y body-parser 4xx se mapean sin registrarse como no manejados', async (t) => {
  const testDatabase = await createTestDatabase('test_observability_mapped')
  t.after(async () => {
    await testDatabase.drop()
  })
  const domainError = new TripNotFoundError()
  const domainControl = { armed: false }
  const domainDatabase = createTestDatabaseProxy(
    testDatabase.database,
    () => domainError,
    domainControl,
  )
  const domainServer = await startTestServer(createApp(domainDatabase))
  await installTestSession(t, domainServer.baseUrl)
  domainControl.armed = true

  try {
    await captureConsoleError(async (calls) => {
      const response = await fetch(`${domainServer.baseUrl}/trips`)
      assert.equal(response.status, 404)
      assert.deepStrictEqual(await response.json(), {
        error: { message: 'Trip not found' },
      })
      assertApiHeaders(response)
      assert.equal(calls.length, 0)
    })
  } finally {
    await domainServer.close()
  }

  const bodyServer = await startTestServer(createApp(testDatabase.database))
  await installTestSession(t, bodyServer.baseUrl)

  try {
    await captureConsoleError(async (calls) => {
      const response = await fetch(`${bodyServer.baseUrl}/trips`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"id": ',
      })
      assert.equal(response.status, 400)
      assert.deepStrictEqual(await response.json(), {
        error: { message: 'Invalid JSON' },
      })
      assertApiHeaders(response)
      assert.equal(calls.length, 0)
    })
  } finally {
    await bodyServer.close()
  }
})
