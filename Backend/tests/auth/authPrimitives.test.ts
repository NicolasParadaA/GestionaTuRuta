import assert from 'node:assert/strict'
import test from 'node:test'
import { parseAuthEnv } from '../../src/auth/config.js'
import {
  PASSWORD_HASH_FORMAT_ERROR,
  hashPassword,
  parsePasswordHash,
  verifyPassword,
} from '../../src/auth/password.js'
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  createSessionToken,
  readSessionCookie,
  serializeClearedSessionCookie,
  serializeSessionCookie,
  verifySessionToken,
} from '../../src/auth/session.js'
import {
  TEST_AUTH_PASSWORD,
  TEST_AUTH_PASSWORD_HASH,
  TEST_AUTH_SESSION_SECRET,
  TEST_AUTH_USERNAME,
} from '../support/auth.js'

const VALID_AUTH_ENV = {
  AUTH_USERNAME: TEST_AUTH_USERNAME,
  AUTH_PASSWORD_HASH: TEST_AUTH_PASSWORD_HASH,
  AUTH_SESSION_SECRET: TEST_AUTH_SESSION_SECRET,
}

test('parseAuthEnv acepta el entorno válido y recorta espacios exteriores', () => {
  const parsed = parseAuthEnv({
    AUTH_USERNAME: ` ${TEST_AUTH_USERNAME} `,
    AUTH_PASSWORD_HASH: ` ${TEST_AUTH_PASSWORD_HASH} `,
    AUTH_SESSION_SECRET: ` ${TEST_AUTH_SESSION_SECRET} `,
  })

  assert.equal(parsed.AUTH_USERNAME, TEST_AUTH_USERNAME)
  assert.equal(parsed.AUTH_PASSWORD_HASH, TEST_AUTH_PASSWORD_HASH)
  assert.equal(parsed.AUTH_SESSION_SECRET, TEST_AUTH_SESSION_SECRET)
})

test('parseAuthEnv exige AUTH_USERNAME no vacío de hasta 100 caracteres', () => {
  for (const username of [undefined, '', '   ', 'a'.repeat(101)]) {
    assert.throws(
      () => parseAuthEnv({ ...VALID_AUTH_ENV, AUTH_USERNAME: username }),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /AUTH_USERNAME/)
        if (typeof username === 'string' && username !== '') {
          assert.equal(error.message.includes(username), false)
        }
        return true
      },
    )
  }

  const maxLength = parseAuthEnv({ ...VALID_AUTH_ENV, AUTH_USERNAME: 'a'.repeat(100) })
  assert.equal(maxLength.AUTH_USERNAME.length, 100)
})

test('parseAuthEnv valida formato scrypt y longitud de clave sin filtrar el hash', () => {
  const invalidHashes = [
    undefined,
    '',
    'texto-plano',
    'bcrypt$c2FsdA$',
    'scrypt$c2FsdA',
    'scrypt$$AAAA',
    'scrypt$c2FsdA$AAAA',
    'scrypt$sa!t$' + 'A'.repeat(86),
    'scrypt$c2FsdA$' + 'A'.repeat(85),
    'scrypt$c2FsdA$' + 'A'.repeat(87),
  ]

  for (const candidate of invalidHashes) {
    assert.throws(
      () => parseAuthEnv({ ...VALID_AUTH_ENV, AUTH_PASSWORD_HASH: candidate }),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /AUTH_PASSWORD_HASH/)
        if (typeof candidate === 'string' && candidate.length > 6) {
          assert.equal(error.message.includes(candidate), false)
        }
        return true
      },
    )
  }
})

test('parseAuthEnv y parsePasswordHash comparten el mensaje canónico del formato scrypt', () => {
  assert.throws(
    () => parsePasswordHash('formato-invalido'),
    (error: unknown) =>
      error instanceof Error && error.message === PASSWORD_HASH_FORMAT_ERROR,
  )
  assert.throws(
    () =>
      parseAuthEnv({
        ...VALID_AUTH_ENV,
        AUTH_PASSWORD_HASH: 'formato-invalido',
      }),
    (error: unknown) =>
      error instanceof Error && error.message.includes(PASSWORD_HASH_FORMAT_ERROR),
  )
})

test('parseAuthEnv exige AUTH_SESSION_SECRET de al menos 32 caracteres sin filtrarlo', () => {
  for (const secret of [undefined, '', 'corto', 'x'.repeat(31), ' '.repeat(32)]) {
    assert.throws(
      () => parseAuthEnv({ ...VALID_AUTH_ENV, AUTH_SESSION_SECRET: secret }),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /AUTH_SESSION_SECRET/)
        if (typeof secret === 'string' && secret !== '') {
          assert.equal(error.message.includes(secret), false)
        }
        return true
      },
    )
  }

  const minLength = parseAuthEnv({ ...VALID_AUTH_ENV, AUTH_SESSION_SECRET: 's'.repeat(32) })
  assert.equal(minLength.AUTH_SESSION_SECRET, 's'.repeat(32))
})

test('hashPassword y verifyPassword usan scrypt con formato base64url y comparan claves de 64 bytes', async () => {
  const encoded = await hashPassword(TEST_AUTH_PASSWORD)
  assert.match(encoded, /^scrypt\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$/)

  const [, saltPart, hashPart] = encoded.split('$')
  assert.ok(saltPart !== undefined && hashPart !== undefined)
  assert.equal(Buffer.from(saltPart, 'base64url').length > 0, true)
  assert.equal(Buffer.from(hashPart, 'base64url').length, 64)
  assert.equal(encoded.includes(TEST_AUTH_PASSWORD), false)

  const second = await hashPassword(TEST_AUTH_PASSWORD)
  assert.notEqual(second, encoded)

  assert.equal(await verifyPassword(TEST_AUTH_PASSWORD, encoded), true)
  assert.equal(await verifyPassword('otra-clave', encoded), false)
  assert.equal(await verifyPassword(TEST_AUTH_PASSWORD, 'formato-invalido'), false)
  assert.equal(await verifyPassword(TEST_AUTH_PASSWORD, TEST_AUTH_PASSWORD_HASH), true)
})

test('createSessionToken y verifySessionToken aceptan tokens válidos y rechazan manipulados, expirados o de otro usuario', () => {
  const now = Date.UTC(2026, 11, 22, 12, 0, 0)
  const token = createSessionToken(TEST_AUTH_USERNAME, TEST_AUTH_SESSION_SECRET, now)

  const verified = verifySessionToken(
    token,
    TEST_AUTH_SESSION_SECRET,
    TEST_AUTH_USERNAME,
    now,
  )
  assert.deepStrictEqual(verified, {
    username: TEST_AUTH_USERNAME,
    expiresAt: now + SESSION_TTL_SECONDS * 1000,
  })

  const tamperedChar = token.endsWith('A') ? 'B' : 'A'
  const tampered = token.slice(0, -1) + tamperedChar
  assert.equal(
    verifySessionToken(tampered, TEST_AUTH_SESSION_SECRET, TEST_AUTH_USERNAME, now),
    null,
  )
  assert.equal(
    verifySessionToken(token, TEST_AUTH_SESSION_SECRET, 'otro-usuario', now),
    null,
  )
  assert.equal(
    verifySessionToken(token, 'otro-secreto-de-al-menos-32-caracteres', TEST_AUTH_USERNAME, now),
    null,
  )
  assert.equal(
    verifySessionToken(
      token,
      TEST_AUTH_SESSION_SECRET,
      TEST_AUTH_USERNAME,
      now + SESSION_TTL_SECONDS * 1000 + 1,
    ),
    null,
  )
  assert.equal(
    verifySessionToken(token, TEST_AUTH_SESSION_SECRET, TEST_AUTH_USERNAME, now + SESSION_TTL_SECONDS * 1000),
    null,
  )

  for (const malformed of ['', 'sin-punto', 'a.b.c', '.', 'e30.', '.e30']) {
    assert.equal(
      verifySessionToken(malformed, TEST_AUTH_SESSION_SECRET, TEST_AUTH_USERNAME, now),
      null,
    )
  }
})

test('las cookies de sesión incluyen HttpOnly, SameSite=Lax, Path=/, 7 días y Secure solo en producción', () => {
  const token = createSessionToken(
    TEST_AUTH_USERNAME,
    TEST_AUTH_SESSION_SECRET,
    Date.UTC(2026, 11, 22, 12, 0, 0),
  )

  const devCookie = serializeSessionCookie(token, { secure: false })
  assert.ok(devCookie.startsWith(`${SESSION_COOKIE_NAME}=${token};`))
  assert.match(devCookie, /Max-Age=604800/)
  assert.match(devCookie, /Path=\//)
  assert.match(devCookie, /HttpOnly/)
  assert.match(devCookie, /SameSite=Lax/)
  assert.match(devCookie, /Expires=/)
  assert.equal(devCookie.includes('Secure'), false)

  const prodCookie = serializeSessionCookie(token, { secure: true })
  assert.match(prodCookie, /; Secure$/)

  const cleared = serializeClearedSessionCookie({ secure: false })
  assert.ok(cleared.startsWith(`${SESSION_COOKIE_NAME}=;`))
  assert.match(cleared, /Max-Age=0/)
  assert.match(cleared, /Expires=Thu, 01 Jan 1970 00:00:00 GMT/)
  assert.match(cleared, /Path=\//)
  assert.match(cleared, /HttpOnly/)
  assert.match(cleared, /SameSite=Lax/)
  assert.equal(cleared.includes('Secure'), false)
  assert.match(serializeClearedSessionCookie({ secure: true }), /; Secure$/)
})

test('readSessionCookie extrae la cookie de sesión entre otras cookies', () => {
  assert.equal(
    readSessionCookie(`otra=1; ${SESSION_COOKIE_NAME}=abc.def; final=2`),
    'abc.def',
  )
  assert.equal(readSessionCookie(undefined), null)
  assert.equal(readSessionCookie('otra=1; final=2'), null)
  assert.equal(readSessionCookie(`${SESSION_COOKIE_NAME}=`), null)
})
