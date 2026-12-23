import { deepStrictEqual, ok, rejects, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  fetchCurrentUser,
  invalidCredentialsMessage,
  loginErrorMessageOf,
  loginWithCredentials,
  logoutErrorMessageOf,
  logoutSession,
} from '../../src/features/auth/data/authApi'
import {
  setUnauthorizedHandler,
  type UnauthorizedHandler,
} from '../../src/features/auth/data/sessionEvents'
import { RequestError } from '../../src/features/fletes/data/errors'
import { fetchRead, fetchWrite } from '../../src/features/fletes/data/http'

const realFetch = globalThis.fetch

function stubFetch(implementation: typeof fetch): void {
  globalThis.fetch = implementation
}

function restoreFetch(): void {
  globalThis.fetch = realFetch
  setUnauthorizedHandler(null)
}

function deferred(): { promise: Promise<void>; release: () => void } {
  let release = () => {}
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  return { promise, release }
}

test('fetchCurrentUser devuelve el usuario, null en 401 y falla en otros estados', async () => {
  try {
    let capturedUrl = ''
    let capturedInit: RequestInit | undefined
    stubFetch((async (input, init) => {
      capturedUrl = String(input)
      capturedInit = init
      return new Response(JSON.stringify({ user: { username: 'conductor' } }), { status: 200 })
    }) as typeof fetch)

    deepStrictEqual(await fetchCurrentUser(), { username: 'conductor' })
    strictEqual(capturedUrl, '/auth/me')
    strictEqual(capturedInit?.method, undefined)

    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'Not authenticated' } }), {
        status: 401,
      })) as typeof fetch)
    strictEqual(await fetchCurrentUser(), null)

    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'fallo' } }), { status: 500 })) as typeof fetch)
    await rejects(fetchCurrentUser(), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'http')
      strictEqual(error.status, 500)
      return true
    })

    stubFetch((async () => new Response('{no-json', { status: 200 })) as typeof fetch)
    await rejects(fetchCurrentUser(), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'invalid')
      return true
    })
  } finally {
    restoreFetch()
  }
})

test('loginWithCredentials envía JSON y devuelve el usuario; 401 es credenciales inválidas', async () => {
  try {
    let capturedUrl = ''
    let capturedInit: RequestInit | undefined
    stubFetch((async (input, init) => {
      capturedUrl = String(input)
      capturedInit = init
      return new Response(JSON.stringify({ user: { username: 'conductor' } }), { status: 200 })
    }) as typeof fetch)

    deepStrictEqual(await loginWithCredentials('conductor', 'clave-de-prueba'), {
      username: 'conductor',
    })
    strictEqual(capturedUrl, '/auth/login')
    strictEqual(capturedInit?.method, 'POST')
    strictEqual(
      new Headers(capturedInit?.headers).get('Content-Type'),
      'application/json',
    )
    strictEqual(
      capturedInit?.body,
      JSON.stringify({ username: 'conductor', password: 'clave-de-prueba' }),
    )

    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'Invalid credentials' } }), {
        status: 401,
      })) as typeof fetch)
    await rejects(loginWithCredentials('conductor', 'mal'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'http')
      strictEqual(error.status, 401)
      strictEqual(loginErrorMessageOf(error), invalidCredentialsMessage)
      return true
    })
    strictEqual(invalidCredentialsMessage, 'Usuario o contraseña incorrectos')

    stubFetch((async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch)
    await rejects(loginWithCredentials('conductor', 'clave'), (error: unknown) => {
      strictEqual(loginErrorMessageOf(error), 'No pudimos iniciar sesión. Inténtalo de nuevo.')
      return true
    })
  } finally {
    restoreFetch()
  }
})

test('logoutSession llama POST /auth/logout y falla si la API no responde ok', async () => {
  try {
    let capturedUrl = ''
    let capturedInit: RequestInit | undefined
    stubFetch((async (input, init) => {
      capturedUrl = String(input)
      capturedInit = init
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as typeof fetch)

    await logoutSession()
    strictEqual(capturedUrl, '/auth/logout')
    strictEqual(capturedInit?.method, 'POST')

    stubFetch((async () => new Response('', { status: 500 })) as typeof fetch)
    await rejects(logoutSession(), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'http')
      strictEqual(error.status, 500)
      strictEqual(logoutErrorMessageOf(error), 'No pudimos cerrar sesión. Inténtalo de nuevo.')
      return true
    })
    strictEqual(
      logoutErrorMessageOf(new RequestError('timeout', 'timeout')),
      'La API tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo.',
    )
    strictEqual(
      logoutErrorMessageOf(new RequestError('offline', 'offline')),
      'Sin conexión. Revisa tu internet e inténtalo de nuevo.',
    )
  } finally {
    restoreFetch()
  }
})

test('un 401 iniciado antes de un nuevo login no expira la sesión nueva', async () => {
  try {
    let notifications = 0
    setUnauthorizedHandler(() => {
      notifications += 1
    })
    const gate = deferred()
    let tripRequests = 0
    stubFetch((async (input) => {
      if (String(input) === '/auth/login') {
        return new Response(JSON.stringify({ user: { username: 'conductor' } }), { status: 200 })
      }
      if (String(input) === '/trips') {
        tripRequests += 1
        if (tripRequests === 1) {
          await gate.promise
        }
        return new Response(JSON.stringify({ error: { message: 'Not authenticated' } }), {
          status: 401,
        })
      }
      return new Response('', { status: 404 })
    }) as typeof fetch)

    const staleRequest = fetchRead('/trips')
    await loginWithCredentials('conductor', 'clave-de-prueba')
    gate.release()
    strictEqual((await staleRequest).status, 401)
    strictEqual(notifications, 0)

    strictEqual((await fetchRead('/trips')).status, 401)
    strictEqual(notifications, 1)
  } finally {
    restoreFetch()
  }
})

test('un cierre de sesión exitoso también invalida 401 en vuelo anteriores', async () => {
  try {
    let notifications = 0
    setUnauthorizedHandler(() => {
      notifications += 1
    })
    const gate = deferred()
    let tripRequests = 0
    stubFetch((async (input) => {
      if (String(input) === '/auth/logout') {
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      }
      if (String(input) === '/trips') {
        tripRequests += 1
        if (tripRequests === 1) await gate.promise
        return new Response('', { status: 401 })
      }
      return new Response('', { status: 404 })
    }) as typeof fetch)

    const staleRequest = fetchRead('/trips')
    await logoutSession()
    gate.release()
    await staleRequest
    strictEqual(notifications, 0)
  } finally {
    restoreFetch()
  }
})

test('401 duplicados en vuelo de la misma sesión notifican una sola vez', async () => {
  try {
    let notifications = 0
    setUnauthorizedHandler(() => {
      notifications += 1
    })
    const firstGate = deferred()
    const secondGate = deferred()
    let tripRequests = 0
    stubFetch((async () => {
      tripRequests += 1
      await (tripRequests === 1 ? firstGate.promise : secondGate.promise)
      return new Response('', { status: 401 })
    }) as typeof fetch)

    const first = fetchRead('/trips')
    const second = fetchRead('/expenses')
    firstGate.release()
    await first
    secondGate.release()
    await second
    strictEqual(notifications, 1)
  } finally {
    restoreFetch()
  }
})

test('un 401 de una API protegida notifica la sesión vencida; /auth no', async () => {
  try {
    let notifications = 0
    const handler: UnauthorizedHandler = () => {
      notifications += 1
    }
    setUnauthorizedHandler(handler)
    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'Not authenticated' } }), {
        status: 401,
      })) as typeof fetch)

    await fetchRead('/trips')
    strictEqual(notifications, 1)
    await fetchRead('/expenses')
    strictEqual(notifications, 2)
    await fetchWrite('/trips/abc', { method: 'PUT' })
    strictEqual(notifications, 3)
    await fetchRead('/auth/me')
    strictEqual(notifications, 3)
    await fetchWrite('/trips', { method: 'POST' })
    strictEqual(notifications, 4)

    stubFetch((async () => new Response('', { status: 500 })) as typeof fetch)
    await fetchRead('/trips')
    strictEqual(notifications, 4)
  } finally {
    restoreFetch()
  }
})
