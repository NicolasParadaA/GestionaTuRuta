import assert from 'node:assert/strict'
import test from 'node:test'
import { createDatabaseClient, createPostgresOptions } from '../src/db.js'

const LOCAL_URL = 'postgres://operador:super-secreta@127.0.0.1:5432/gestion'
const PRODUCTION_URL = `${LOCAL_URL}?sslmode=verify-full`

test('createPostgresOptions usa valores por defecto acotados y SSL explícito', () => {
  const options = createPostgresOptions({
    NODE_ENV: 'production',
    DATABASE_URL: PRODUCTION_URL,
  })

  assert.equal(options.prepare, false)
  assert.equal(options.max, 5)
  assert.equal(options.connect_timeout, 10)
  assert.equal(options.idle_timeout, 30)
  assert.equal(options.query_timeout, 15)
  assert.equal(options.max_lifetime, 600)
  assert.equal(options.keep_alive, 60)
  assert.equal(options.ssl, 'verify-full')
})

test('createPostgresOptions deriva SSL local fuera de producción y aplica overrides', () => {
  const localOptions = createPostgresOptions({
    NODE_ENV: 'test',
    DATABASE_URL: LOCAL_URL,
  })
  assert.equal(localOptions.ssl, false)
  assert.equal(localOptions.prepare, false)

  const disabledOptions = createPostgresOptions({
    NODE_ENV: 'test',
    DATABASE_URL: `${LOCAL_URL}?sslmode=disable`,
  })
  assert.equal(disabledOptions.ssl, false)

  const preferOptions = createPostgresOptions({
    NODE_ENV: 'test',
    DATABASE_URL: `${LOCAL_URL}?sslmode=prefer`,
  })
  assert.equal(preferOptions.ssl, 'prefer')

  const overridden = createPostgresOptions({
    NODE_ENV: 'production',
    DATABASE_URL: `${LOCAL_URL}?sslmode=require`,
    DB_POOL_MAX: '12',
    DB_CONNECT_TIMEOUT_SECONDS: '20',
    DB_IDLE_TIMEOUT_SECONDS: '45',
    DB_QUERY_TIMEOUT_SECONDS: '25',
    DB_MAX_LIFETIME_SECONDS: '900',
  })
  assert.equal(overridden.ssl, 'require')
  assert.equal(overridden.max, 12)
  assert.equal(overridden.connect_timeout, 20)
  assert.equal(overridden.idle_timeout, 45)
  assert.equal(overridden.query_timeout, 25)
  assert.equal(overridden.max_lifetime, 900)
  assert.equal(overridden.keep_alive, 60)

  const testPool = createPostgresOptions(
    { NODE_ENV: 'test', DATABASE_URL: LOCAL_URL },
    { max: 1, onnotice: () => {} },
  )
  assert.equal(testPool.max, 1)
  assert.equal(typeof testPool.onnotice, 'function')
})

test('createDatabaseClient rechaza configuración de producción inválida sin filtrar la URL', async () => {
  assert.throws(
    () => createDatabaseClient({ NODE_ENV: 'production', DATABASE_URL: LOCAL_URL }),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, /sslmode|production/i)
      assert.equal(error.message.includes('super-secreta'), false)
      assert.equal(error.message.includes(LOCAL_URL), false)
      return true
    },
  )

  const localClient = createDatabaseClient({ NODE_ENV: 'test', DATABASE_URL: LOCAL_URL })
  try {
    assert.equal(typeof localClient, 'function')
  } finally {
    await localClient.end({ timeout: 1 })
  }
})
