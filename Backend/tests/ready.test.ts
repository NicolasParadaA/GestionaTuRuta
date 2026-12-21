import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { createApp } from '../src/app.js'
import { createTestDatabase } from './support/testDatabase.js'
import { startTestServer } from './support/testServer.js'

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

test('GET /ready responde 503 not ready sin filtrar el error ni la URL', async () => {
  const secretUrl = 'postgres://operador:super-secreta@db.interno:5432/gestion'
  const database = {
    execute: async () => {
      throw new Error(`connect failed for ${secretUrl}`)
    },
  } as unknown as Parameters<typeof createApp>[0]
  const server = await startTestServer(createApp(database))

  try {
    const response = await fetch(`${server.baseUrl}/ready`)
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const text = await response.text()
    assert.deepStrictEqual(JSON.parse(text), { status: 'not ready' })
    assert.equal(text.includes(secretUrl), false)
    assert.equal(text.includes('super-secreta'), false)
    assert.equal(text.includes('db.interno'), false)
  } finally {
    await server.close()
  }
})

test('GET /ready responde 503 cuando la consulta supera READINESS_TIMEOUT_MS', async () => {
  const previous = process.env.READINESS_TIMEOUT_MS
  process.env.READINESS_TIMEOUT_MS = '25'
  const database = {
    execute: () => new Promise(() => {}),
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
    const startedAt = Date.now()
    const response = await fetch(`${server.baseUrl}/ready`)
    const elapsed = Date.now() - startedAt

    assert.equal(response.status, 503)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepStrictEqual(await response.json(), { status: 'not ready' })
    assert.ok(elapsed >= 15, `timeout fired too early: ${elapsed}ms`)
    assert.ok(elapsed < 1500, `timeout was not bounded: ${elapsed}ms`)
  } finally {
    await server.close()
  }
})
