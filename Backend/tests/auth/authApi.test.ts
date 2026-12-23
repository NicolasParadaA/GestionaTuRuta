import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import express from 'express'
import { createApp } from '../../src/app.js'
import { createAuthMiddleware } from '../../src/auth/routes.js'
import {
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
  createSessionToken,
} from '../../src/auth/session.js'
import {
  TEST_AUTH_PASSWORD,
  TEST_AUTH_PASSWORD_HASH,
  TEST_AUTH_SESSION_SECRET,
  TEST_AUTH_USERNAME,
} from '../support/auth.js'
import { startTestServer } from '../support/testServer.js'

type AuthEnvOverrides = {
  AUTH_USERNAME?: string | undefined
  AUTH_PASSWORD_HASH?: string | undefined
  AUTH_SESSION_SECRET?: string | undefined
  NODE_ENV?: string | undefined
}

function setAuthEnv(overrides: AuthEnvOverrides): () => void {
  const keys = [
    'AUTH_USERNAME',
    'AUTH_PASSWORD_HASH',
    'AUTH_SESSION_SECRET',
    'NODE_ENV',
  ] as const
  const previous = new Map<string, string | undefined>()
  for (const key of keys) previous.set(key, process.env[key])

  process.env.AUTH_USERNAME = overrides.AUTH_USERNAME ?? TEST_AUTH_USERNAME
  process.env.AUTH_PASSWORD_HASH =
    overrides.AUTH_PASSWORD_HASH ?? TEST_AUTH_PASSWORD_HASH
  process.env.AUTH_SESSION_SECRET =
    overrides.AUTH_SESSION_SECRET ?? TEST_AUTH_SESSION_SECRET
  if (overrides.NODE_ENV === undefined) {
    process.env.NODE_ENV = 'test'
  } else {
    process.env.NODE_ENV = overrides.NODE_ENV
  }

  return () => {
    for (const key of keys) {
      const value = previous.get(key)
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

function createUnusedDatabase(): Parameters<typeof createApp>[0] {
  return {
    select: () => {
      throw new Error('database should not be accessed')
    },
    insert: () => {
      throw new Error('database should not be accessed')
    },
    transaction: async () => {
      throw new Error('database should not be accessed')
    },
  } as unknown as Parameters<typeof createApp>[0]
}

function createPublicDatabase(): Parameters<typeof createApp>[0] {
  return {
    execute: async () => [],
    select: () => {
      throw new Error('database should not be accessed')
    },
  } as unknown as Parameters<typeof createApp>[0]
}

async function startAuthServer(
  t: TestContext,
  overrides: AuthEnvOverrides = {},
  database: Parameters<typeof createApp>[0] = createUnusedDatabase(),
): Promise<string> {
  const restore = setAuthEnv(overrides)
  let app: ReturnType<typeof createApp>
  try {
    app = createApp(database)
  } finally {
    restore()
  }
  const server = await startTestServer(app)
  t.after(() => server.close())
  return server.baseUrl
}

function cookieHeader(token: string): { Cookie: string } {
  return { Cookie: `${SESSION_COOKIE_NAME}=${token}` }
}

function firstSetCookie(response: Response): string {
  const setCookies = response.headers.getSetCookie?.() ?? []
  const value = setCookies[0] ?? response.headers.get('set-cookie')
  assert.ok(value)
  return value
}

async function login(
  baseUrl: string,
  username: string = TEST_AUTH_USERNAME,
  password: string = TEST_AUTH_PASSWORD,
): Promise<Response> {
  return fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
}

test('POST /auth/login con credenciales válidas devuelve usuario y cookie de sesión', async (t) => {
  const baseUrl = await startAuthServer(t)
  const response = await login(baseUrl)

  assert.equal(response.status, 200)
  assert.deepStrictEqual(await response.json(), {
    user: { username: TEST_AUTH_USERNAME },
  })

  const setCookie = firstSetCookie(response)
  assert.ok(setCookie.startsWith(`${SESSION_COOKIE_NAME}=`))
  assert.match(setCookie, /Max-Age=604800/)
  assert.match(setCookie, /Path=\//)
  assert.match(setCookie, /HttpOnly/)
  assert.match(setCookie, /SameSite=Lax/)
  assert.equal(setCookie.includes('Secure'), false)
  assert.equal(setCookie.includes(TEST_AUTH_PASSWORD), false)
})

test('POST /auth/login agrega Secure a la cookie cuando NODE_ENV=production', async (t) => {
  const baseUrl = await startAuthServer(t, { NODE_ENV: 'production' })
  const response = await login(baseUrl)

  assert.equal(response.status, 200)
  assert.match(firstSetCookie(response), /; Secure$/)
})

test('POST /auth/login rechaza bodies malformados con 400 Invalid credentials payload', async (t) => {
  const baseUrl = await startAuthServer(t)

  const malformedBodies: unknown[] = [
    {},
    { username: TEST_AUTH_USERNAME },
    { password: TEST_AUTH_PASSWORD },
    { username: 123, password: TEST_AUTH_PASSWORD },
    { username: TEST_AUTH_USERNAME, password: null },
    [],
  ]

  for (const body of malformedBodies) {
    const response = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    assert.equal(response.status, 400)
    assert.deepStrictEqual(await response.json(), {
      error: { message: 'Invalid credentials payload' },
    })
    assert.equal(response.headers.get('set-cookie'), null)
  }

  const withoutJsonContentType = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ username: TEST_AUTH_USERNAME, password: TEST_AUTH_PASSWORD }),
  })
  assert.equal(withoutJsonContentType.status, 400)
  assert.deepStrictEqual(await withoutJsonContentType.json(), {
    error: { message: 'Invalid credentials payload' },
  })

  const malformedJson = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"username": ',
  })
  assert.equal(malformedJson.status, 400)
  assert.deepStrictEqual(await malformedJson.json(), {
    error: { message: 'Invalid credentials payload' },
  })
  assert.equal(malformedJson.headers.get('set-cookie'), null)
})

test('POST /auth/login rechaza contraseña incorrecta o usuario desconocido con el mismo 401', async (t) => {
  const baseUrl = await startAuthServer(t)

  const wrongPassword = await login(baseUrl, TEST_AUTH_USERNAME, 'contrasena-incorrecta')
  const unknownUser = await login(baseUrl, 'usuario-desconocido', TEST_AUTH_PASSWORD)

  for (const response of [wrongPassword, unknownUser]) {
    assert.equal(response.status, 401)
    assert.deepStrictEqual(await response.json(), {
      error: { message: 'Invalid credentials' },
    })
    assert.equal(response.headers.get('set-cookie'), null)
  }
})

test('el router de auth conserva el contrato de login malformado en cualquier montaje', async (t) => {
  const app = express()
  app.use(express.json({ limit: '100kb' }))
  app.use(
    '/cualquier-montaje',
    ...createAuthMiddleware(
      {
        AUTH_USERNAME: TEST_AUTH_USERNAME,
        AUTH_PASSWORD_HASH: TEST_AUTH_PASSWORD_HASH,
        AUTH_SESSION_SECRET: TEST_AUTH_SESSION_SECRET,
      },
      { secureCookies: false },
    ),
  )
  const server = await startTestServer(app)
  t.after(() => server.close())

  const response = await fetch(`${server.baseUrl}/cualquier-montaje/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"username": ',
  })
  assert.equal(response.status, 400)
  assert.deepStrictEqual(await response.json(), {
    error: { message: 'Invalid credentials payload' },
  })
})

test('GET /auth/me devuelve el usuario con sesión válida y 401 sin sesión o con token inválido', async (t) => {
  const baseUrl = await startAuthServer(t)
  const loginResponse = await login(baseUrl)
  const setCookie = firstSetCookie(loginResponse)
  const cookiePair = setCookie.split(';')[0]
  assert.ok(cookiePair !== undefined)

  const authenticated = await fetch(`${baseUrl}/auth/me`, {
    headers: { Cookie: cookiePair },
  })
  assert.equal(authenticated.status, 200)
  assert.deepStrictEqual(await authenticated.json(), {
    user: { username: TEST_AUTH_USERNAME },
  })

  const unauthenticated = await fetch(`${baseUrl}/auth/me`)
  assert.equal(unauthenticated.status, 401)
  assert.deepStrictEqual(await unauthenticated.json(), {
    error: { message: 'Not authenticated' },
  })

  const now = Date.now()
  const invalidCookies = [
    `${SESSION_COOKIE_NAME}=${createSessionToken(TEST_AUTH_USERNAME, TEST_AUTH_SESSION_SECRET, now - (SESSION_TTL_SECONDS + 5) * 1000)}`,
    `${SESSION_COOKIE_NAME}=${createSessionToken('otro-usuario', TEST_AUTH_SESSION_SECRET, now)}`,
    `${SESSION_COOKIE_NAME}=${cookiePair.slice(0, -1)}${cookiePair.endsWith('A') ? 'B' : 'A'}`,
    `${SESSION_COOKIE_NAME}=token-invalido`,
  ]

  for (const cookie of invalidCookies) {
    const response = await fetch(`${baseUrl}/auth/me`, { headers: { Cookie: cookie } })
    assert.equal(response.status, 401)
    assert.deepStrictEqual(await response.json(), {
      error: { message: 'Not authenticated' },
    })
  }
})

test('POST /auth/logout responde ok y limpia la cookie de sesión', async (t) => {
  const baseUrl = await startAuthServer(t)

  for (const headers of [{}, cookieHeader(createSessionToken(TEST_AUTH_USERNAME, TEST_AUTH_SESSION_SECRET))]) {
    const response = await fetch(`${baseUrl}/auth/logout`, { method: 'POST', headers })
    assert.equal(response.status, 200)
    assert.deepStrictEqual(await response.json(), { ok: true })
    const setCookie = firstSetCookie(response)
    assert.ok(setCookie.startsWith(`${SESSION_COOKIE_NAME}=;`))
    assert.match(setCookie, /Max-Age=0/)
    assert.match(setCookie, /HttpOnly/)
    assert.match(setCookie, /SameSite=Lax/)
    assert.match(setCookie, /Path=\//)
  }
})

test('las rutas /trips y /expenses requieren sesión válida y rechazan tokens manipulados, expirados o de otro usuario', async (t) => {
  const baseUrl = await startAuthServer(t)
  const now = Date.now()
  const tokens = [
    null,
    'token-invalido',
    createSessionToken('otro-usuario', TEST_AUTH_SESSION_SECRET, now),
    createSessionToken(TEST_AUTH_USERNAME, TEST_AUTH_SESSION_SECRET, now - (SESSION_TTL_SECONDS + 5) * 1000),
  ]

  const protectedRequests: Array<{ method: string; path: string }> = [
    { method: 'GET', path: '/trips' },
    { method: 'POST', path: '/trips' },
    { method: 'GET', path: '/trips/flete-1' },
    { method: 'PUT', path: '/trips/flete-1' },
    { method: 'PUT', path: '/trips/flete-1/finished' },
    { method: 'PUT', path: '/trips/flete-1/expenses' },
    { method: 'GET', path: '/expenses' },
    { method: 'PUT', path: '/expenses' },
  ]

  for (const request of protectedRequests) {
    for (const token of tokens) {
      const headers: Record<string, string> = {}
      if (token !== null) headers['Cookie'] = `${SESSION_COOKIE_NAME}=${token}`
      if (request.method === 'POST' || request.method === 'PUT') {
        headers['Content-Type'] = 'application/json'
      }
      const response = await fetch(`${baseUrl}${request.path}`, {
        method: request.method,
        headers,
        ...(request.method === 'POST' || request.method === 'PUT'
          ? { body: '{"invalido":' }
          : {}),
      })
      assert.equal(response.status, 401, `${request.method} ${request.path}`)
      assert.deepStrictEqual(await response.json(), {
        error: { message: 'Not authenticated' },
      })
    }
  }
})

test('las rutas públicas /health, /ready y /auth/* no exigen cookie y preservan su contrato', async (t) => {
  const baseUrl = await startAuthServer(t, {}, createPublicDatabase())

  const health = await fetch(`${baseUrl}/health`)
  assert.equal(health.status, 200)
  assert.deepStrictEqual(await health.json(), { status: 'ok' })

  const ready = await fetch(`${baseUrl}/ready`)
  assert.equal(ready.status, 200)
  assert.deepStrictEqual(await ready.json(), { status: 'ready' })

  const me = await fetch(`${baseUrl}/auth/me`)
  assert.equal(me.status, 401)
  assert.deepStrictEqual(await me.json(), {
    error: { message: 'Not authenticated' },
  })

  const logout = await fetch(`${baseUrl}/auth/logout`, { method: 'POST' })
  assert.equal(logout.status, 200)
  assert.deepStrictEqual(await logout.json(), { ok: true })
})

test('con sesión válida una ruta protegida mantiene la convención de JSON malformado', async (t) => {
  const baseUrl = await startAuthServer(t)
  const loginResponse = await login(baseUrl)
  const cookiePair = firstSetCookie(loginResponse).split(';')[0]
  assert.ok(cookiePair !== undefined)

  const response = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { Cookie: cookiePair, 'Content-Type': 'application/json' },
    body: '{"id": ',
  })
  assert.equal(response.status, 400)
  assert.deepStrictEqual(await response.json(), {
    error: { message: 'Invalid JSON' },
  })
})
