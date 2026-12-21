import assert from 'node:assert/strict'
import test from 'node:test'
import { parseDatabaseEnv } from '../src/env.js'

const BASE_URL = 'postgres://operador:super-secreta@db.interno:5432/gestion'

function urlWithMode(mode: string | null): string {
  return mode === null ? BASE_URL : `${BASE_URL}?sslmode=${mode}`
}

function assertRedactedError(
  action: () => unknown,
  expectedPattern: RegExp,
  extraForbidden: string[] = [],
): void {
  assert.throws(action, (error: unknown) => {
    assert.ok(error instanceof Error)
    const message = error.message
    assert.match(message, expectedPattern)
    for (const forbidden of [
      BASE_URL,
      'operador',
      'super-secreta',
      'db.interno',
      ...extraForbidden,
    ]) {
      assert.equal(message.includes(forbidden), false, `error leaked ${forbidden}: ${message}`)
    }
    return true
  })
}

test('en producción acepta sslmode=require y sslmode=verify-full', () => {
  for (const mode of ['require', 'verify-full']) {
    const url = urlWithMode(mode)
    const parsed = parseDatabaseEnv({ NODE_ENV: 'production', DATABASE_URL: url })
    assert.equal(parsed.DATABASE_URL, url)
    assert.equal(parsed.DATABASE_SSL_MODE, mode)
  }
})

test('en producción rechaza sslmode ausente, local o desconocido sin filtrar la URL', () => {
  for (const mode of [null, 'disable', 'prefer', 'allow', 'verify-ca', 'unknown']) {
    const url = urlWithMode(mode)
    assertRedactedError(
      () => parseDatabaseEnv({ NODE_ENV: 'production', DATABASE_URL: url }),
      /sslmode|production/i,
    )
  }
})

test('fuera de producción acepta sslmode local y ausente y rechaza modos desconocidos', () => {
  const expectedModes = new Map<string | null, string | null>([
    [null, null],
    ['disable', 'disable'],
    ['prefer', 'prefer'],
    ['allow', 'allow'],
    ['require', 'require'],
    ['verify-full', 'verify-full'],
  ])

  for (const [mode, expected] of expectedModes) {
    const url = urlWithMode(mode)
    const parsed = parseDatabaseEnv({ NODE_ENV: 'test', DATABASE_URL: url })
    assert.equal(parsed.DATABASE_URL, url)
    assert.equal(parsed.DATABASE_SSL_MODE, expected)
  }

  for (const mode of ['verify-ca', 'unknown']) {
    const url = urlWithMode(mode)
    assertRedactedError(
      () => parseDatabaseEnv({ NODE_ENV: 'test', DATABASE_URL: url }),
      /sslmode/i,
    )
  }
})

test('acepta overrides numéricos válidos y los devuelve como números', () => {
  const parsed = parseDatabaseEnv({
    NODE_ENV: 'test',
    DATABASE_URL: BASE_URL,
    DB_POOL_MAX: ' 12 ',
    DB_CONNECT_TIMEOUT_SECONDS: '20',
    DB_IDLE_TIMEOUT_SECONDS: '45',
    DB_QUERY_TIMEOUT_SECONDS: '30',
    DB_MAX_LIFETIME_SECONDS: '900',
  })

  assert.equal(parsed.DB_POOL_MAX, 12)
  assert.equal(parsed.DB_CONNECT_TIMEOUT_SECONDS, 20)
  assert.equal(parsed.DB_IDLE_TIMEOUT_SECONDS, 45)
  assert.equal(parsed.DB_QUERY_TIMEOUT_SECONDS, 30)
  assert.equal(parsed.DB_MAX_LIFETIME_SECONDS, 900)

  const maxBounds = parseDatabaseEnv({
    NODE_ENV: 'test',
    DATABASE_URL: BASE_URL,
    DB_POOL_MAX: '50',
    DB_CONNECT_TIMEOUT_SECONDS: '300',
    DB_IDLE_TIMEOUT_SECONDS: '3600',
    DB_QUERY_TIMEOUT_SECONDS: '300',
    DB_MAX_LIFETIME_SECONDS: '86400',
  })
  assert.equal(maxBounds.DB_POOL_MAX, 50)
  assert.equal(maxBounds.DB_CONNECT_TIMEOUT_SECONDS, 300)
  assert.equal(maxBounds.DB_IDLE_TIMEOUT_SECONDS, 3600)
  assert.equal(maxBounds.DB_QUERY_TIMEOUT_SECONDS, 300)
  assert.equal(maxBounds.DB_MAX_LIFETIME_SECONDS, 86400)
})

test('rechaza overrides numéricos fuera de rango o no numéricos sin filtrar la URL', () => {
  const invalidValues: Array<[string, string[]]> = [
    ['DB_POOL_MAX', ['0', '-1', '1.5', '51', 'abc', '']],
    ['DB_CONNECT_TIMEOUT_SECONDS', ['0', '-1', '301', 'abc', 'Infinity']],
    ['DB_IDLE_TIMEOUT_SECONDS', ['0', '-20', '3601', 'abc']],
    ['DB_QUERY_TIMEOUT_SECONDS', ['0', '-1', '301', 'abc']],
    ['DB_MAX_LIFETIME_SECONDS', ['0', '-1', '86401', 'abc']],
  ]

  for (const [name, values] of invalidValues) {
    for (const value of values) {
      assertRedactedError(
        () =>
          parseDatabaseEnv({
            NODE_ENV: 'test',
            DATABASE_URL: BASE_URL,
            [name]: value,
          }),
        new RegExp(name),
      )
    }
  }
})
