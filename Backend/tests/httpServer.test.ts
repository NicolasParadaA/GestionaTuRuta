import assert from 'node:assert/strict'
import type { Server } from 'node:http'
import test, { type TestContext } from 'node:test'
import express, { type Express } from 'express'
import { startHttpServer, type ServerLogger } from '../src/httpServer.js'

interface FakeDatabaseClient {
  end(options?: { timeout?: number }): Promise<void>
}

function createFakeClient(endCalls: Array<{ timeout?: number } | undefined>): {
  client: FakeDatabaseClient
} {
  return {
    client: {
      async end(options?: { timeout?: number }) {
        endCalls.push(options)
      },
    },
  }
}

function captureLogger(): { logger: ServerLogger; info: string[]; errors: string[] } {
  const info: string[] = []
  const errors: string[] = []
  return {
    logger: {
      info: (message) => info.push(message),
      error: (message) => errors.push(message),
    },
    info,
    errors,
  }
}

async function startBlockingServer(
  t: TestContext,
  app: Express,
): Promise<{ server: Server; port: number }> {
  const server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener))
  })
  t.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      }),
  )
  const address = server.address()
  assert.ok(address !== null && typeof address !== 'string')
  return { server, port: address.port }
}

test('startHttpServer espera requests en vuelo antes de cerrar la base al hacer shutdown', async () => {
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  let entered!: () => void
  const enteredRequest = new Promise<void>((resolve) => {
    entered = resolve
  })

  const app = express()
  app.get('/slow', async (_req, res) => {
    entered()
    await gate
    res.status(200).json({ ok: true })
  })

  const endCalls: Array<{ timeout?: number } | undefined> = []
  const { client } = createFakeClient(endCalls)
  const { logger } = captureLogger()
  const exitCodes: number[] = []

  const handle = await startHttpServer({
    app,
    databaseClient: client,
    port: 0,
    host: '127.0.0.1',
    shutdownDrainMs: 2000,
    logger,
    exit: (code) => exitCodes.push(code),
    installSignalHandlers: false,
  })
  assert.ok(handle !== null)
  const baseUrl = `http://127.0.0.1:${handle.port}`

  const responsePromise = fetch(`${baseUrl}/slow`)
  await enteredRequest
  const shutdownPromise = handle.shutdown('SIGTERM')
  await new Promise((resolve) => setTimeout(resolve, 25))

  assert.equal(endCalls.length, 0)

  release()
  const response = await responsePromise
  assert.equal(response.status, 200)
  assert.deepStrictEqual(await response.json(), { ok: true })
  await shutdownPromise

  assert.deepStrictEqual(endCalls, [{ timeout: 5 }])
  assert.deepStrictEqual(exitCodes, [0])
})

test('startHttpServer corta conexiones al agotar SHUTDOWN_DRAIN_MS y luego cierra la base', async () => {
  let entered!: () => void
  const enteredRequest = new Promise<void>((resolve) => {
    entered = resolve
  })
  const app = express()
  app.get('/hang', () => {
    entered()
  })

  const endCalls: Array<{ timeout?: number } | undefined> = []
  const { client } = createFakeClient(endCalls)
  const { logger, errors } = captureLogger()
  const exitCodes: number[] = []

  const handle = await startHttpServer({
    app,
    databaseClient: client,
    port: 0,
    host: '127.0.0.1',
    shutdownDrainMs: 40,
    logger,
    exit: (code) => exitCodes.push(code),
    installSignalHandlers: false,
  })
  assert.ok(handle !== null)
  const baseUrl = `http://127.0.0.1:${handle.port}`

  const requestOutcome = fetch(`${baseUrl}/hang`).then(
    () => 'responded',
    () => 'aborted',
  )
  await enteredRequest
  const startedAt = Date.now()
  await handle.shutdown('SIGTERM')
  const elapsed = Date.now() - startedAt
  await requestOutcome

  assert.ok(elapsed >= 25, `shutdown resolved too early: ${elapsed}ms`)
  assert.ok(elapsed < 1000, `shutdown took too long: ${elapsed}ms`)
  assert.ok(errors.some((message) => message.includes('timed out')))
  assert.deepStrictEqual(endCalls, [{ timeout: 5 }])
  assert.deepStrictEqual(exitCodes, [0])
})

test('startHttpServer cierra la base y marca exitCode no cero ante EADDRINUSE sin error no manejado', async (t) => {
  const { port } = await startBlockingServer(t, express())
  const endCalls: Array<{ timeout?: number } | undefined> = []
  const { client } = createFakeClient(endCalls)
  const { logger, errors } = captureLogger()
  const exitCodes: number[] = []

  const handle = await startHttpServer({
    app: express(),
    databaseClient: client,
    port,
    host: '127.0.0.1',
    shutdownDrainMs: 1000,
    logger,
    setExitCode: (code) => exitCodes.push(code),
    exit: () => {
      throw new Error('exit must not be called on listen errors')
    },
    installSignalHandlers: false,
  })

  assert.equal(handle, null)
  assert.equal(errors.length, 1)
  assert.match(errors[0] ?? '', /already in use|EADDRINUSE/i)
  assert.equal(errors[0]?.includes('Error:'), false)
  assert.deepStrictEqual(endCalls, [{ timeout: 5 }])
  assert.deepStrictEqual(exitCodes, [1])
})

test('un segundo shutdown fuerza la salida durante el drenado', async () => {
  let entered!: () => void
  const enteredRequest = new Promise<void>((resolve) => {
    entered = resolve
  })
  const app = express()
  app.get('/hang', () => {
    entered()
  })

  const endCalls: Array<{ timeout?: number } | undefined> = []
  const { client } = createFakeClient(endCalls)
  const { logger } = captureLogger()
  const exitCodes: number[] = []

  const handle = await startHttpServer({
    app,
    databaseClient: client,
    port: 0,
    host: '127.0.0.1',
    shutdownDrainMs: 5000,
    logger,
    exit: (code) => exitCodes.push(code),
    installSignalHandlers: false,
  })
  assert.ok(handle !== null)
  const baseUrl = `http://127.0.0.1:${handle.port}`

  const requestOutcome = fetch(`${baseUrl}/hang`).then(
    () => 'responded',
    () => 'aborted',
  )
  await enteredRequest

  const firstShutdown = handle.shutdown('SIGTERM')
  await new Promise((resolve) => setTimeout(resolve, 20))
  const startedAt = Date.now()
  await handle.shutdown('SIGINT')
  await firstShutdown
  const elapsed = Date.now() - startedAt
  await requestOutcome

  assert.ok(elapsed < 1000, `forced shutdown took too long: ${elapsed}ms`)
  assert.deepStrictEqual(exitCodes, [1])
  assert.equal(endCalls.length, 0)
})
