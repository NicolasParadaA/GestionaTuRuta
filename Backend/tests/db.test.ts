import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { parseDatabaseEnv } from '../src/shared/env.js'
import { createDatabaseClient, createPostgresOptions } from '../src/shared/postgresConfig.js'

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
    DATABASE_URL: `${LOCAL_URL}?sslmode=verify-full`,
    DB_POOL_MAX: '12',
    DB_CONNECT_TIMEOUT_SECONDS: '20',
    DB_IDLE_TIMEOUT_SECONDS: '45',
    DB_QUERY_TIMEOUT_SECONDS: '25',
    DB_MAX_LIFETIME_SECONDS: '900',
  })
  assert.equal(overridden.ssl, 'verify-full')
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
  for (const url of [LOCAL_URL, `${LOCAL_URL}?sslmode=require`]) {
    assert.throws(
      () => createDatabaseClient({ NODE_ENV: 'production', DATABASE_URL: url }),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /sslmode|production/i)
        assert.equal(error.message.includes('super-secreta'), false)
        assert.equal(error.message.includes(LOCAL_URL), false)
        return true
      },
    )
  }

  const localClient = createDatabaseClient({ NODE_ENV: 'test', DATABASE_URL: LOCAL_URL })
  try {
    assert.equal(typeof localClient, 'function')
  } finally {
    await localClient.end({ timeout: 1 })
  }
})

test('un env sin parsear con DATABASE_SSL_MODE plausible no evade validación ni deja números como strings', () => {
  assert.throws(
    () =>
      createPostgresOptions({
        NODE_ENV: 'production',
        DATABASE_URL: LOCAL_URL,
        DATABASE_SSL_MODE: 'verify-full',
      }),
    /sslmode must be "verify-full" in production$/,
  )

  assert.throws(
    () =>
      createPostgresOptions({
        NODE_ENV: 'test',
        DATABASE_URL: 'not-a-postgres-url',
        DATABASE_SSL_MODE: null,
      }),
    /DATABASE_URL must be a PostgreSQL connection string$/,
  )

  const options = createPostgresOptions({
    NODE_ENV: 'test',
    DATABASE_URL: LOCAL_URL,
    DATABASE_SSL_MODE: 'verify-full',
    DB_POOL_MAX: '12',
  })
  assert.equal(options.max, 12)
  assert.equal(options.ssl, false)
})

test('createPostgresOptions usa la CA configurada solo con verify-full y falla sin filtrar rutas', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'gestion-rutas-ca-'))
  const caPath = join(scratch, 'supabase-ca-2021.crt')
  const ca = '-----BEGIN CERTIFICATE-----\ntest-ca\n-----END CERTIFICATE-----\n'
  writeFileSync(caPath, ca)
  try {
    const options = createPostgresOptions({
      NODE_ENV: 'production',
      DATABASE_URL: `${PRODUCTION_URL}`,
      DB_SSL_CA_PATH: caPath,
    })
    assert.deepEqual(options.ssl, { ca, rejectUnauthorized: true })

    assert.throws(
      () =>
        createPostgresOptions({
          NODE_ENV: 'test',
          DATABASE_URL: `${LOCAL_URL}?sslmode=require`,
          DB_SSL_CA_PATH: caPath,
        }),
      /DB_SSL_CA_PATH: requires sslmode=verify-full$/,
    )
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }

  assert.throws(
    () =>
      createPostgresOptions({
        NODE_ENV: 'production',
        DATABASE_URL: PRODUCTION_URL,
        DB_SSL_CA_PATH: join(tmpdir(), 'gestion-rutas-ca-inexistente.crt'),
      }),
    /DB_SSL_CA_PATH: could not read CA certificate file$/,
  )
})

test('parseDatabaseEnv y createPostgresOptions comparten límites y mensaje de DB_POOL_MAX', () => {
  const parsedEnv = parseDatabaseEnv({ NODE_ENV: 'test', DATABASE_URL: LOCAL_URL })

  for (const max of [1, 50]) {
    assert.equal(parseDatabaseEnv({ NODE_ENV: 'test', DATABASE_URL: LOCAL_URL, DB_POOL_MAX: String(max) }).DB_POOL_MAX, max)
    assert.equal(createPostgresOptions(parsedEnv, { max }).max, max)
  }

  for (const invalid of [0, 51, 1.5]) {
    let envMessage = ''
    assert.throws(
      () => parseDatabaseEnv({ NODE_ENV: 'test', DATABASE_URL: LOCAL_URL, DB_POOL_MAX: String(invalid) }),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        envMessage = error.message
        return true
      },
    )
    assert.match(envMessage, /DB_POOL_MAX: must be an integer between 1 and 50/)

    assert.throws(
      () => createPostgresOptions(parsedEnv, { max: invalid }),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.equal(error.message, 'DB_POOL_MAX: must be an integer between 1 and 50')
        assert.equal(envMessage.includes(error.message), true)
        return true
      },
    )
  }
})
