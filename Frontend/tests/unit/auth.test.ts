import { deepStrictEqual, ok, rejects, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  emailNotVerifiedMessage,
  fetchCurrentUser,
  forgotPasswordErrorMessageOf,
  invalidCredentialsMessage,
  loginErrorMessageOf,
  loginWithCredentials,
  logoutErrorMessageOf,
  logoutSession,
  requestPasswordReset,
  resetPassword,
  resetPasswordErrorMessageOf,
  userDisabledMessage,
  verifyEmail,
  verifyEmailErrorMessageOf,
} from '../../src/features/auth/data/authApi'
import {
  setUnauthorizedHandler,
  type UnauthorizedHandler,
} from '../../src/features/auth/data/sessionEvents'
import { RequestError } from '../../src/features/fletes/data/errors'
import { fetchRead, fetchWrite } from '../../src/features/fletes/data/http'

const realFetch = globalThis.fetch

const offlineMessage = 'Sin conexión. Revisa tu internet e inténtalo de nuevo.'
const timeoutMessage =
  'La API tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo.'

const sampleUser = {
  id: 'user-1',
  name: 'Conductor',
  email: 'conductor@example.test',
  role: 'user',
  emailVerified: true,
}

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
      return new Response(JSON.stringify({ user: sampleUser }), { status: 200 })
    }) as typeof fetch)

    deepStrictEqual(await fetchCurrentUser(), sampleUser)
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

    stubFetch((async () =>
      new Response(JSON.stringify({ user: { username: 'conductor' } }), {
        status: 200,
      })) as typeof fetch)
    await rejects(fetchCurrentUser(), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'invalid')
      return true
    })
  } finally {
    restoreFetch()
  }
})

test('loginWithCredentials envía correo y contraseña y devuelve el usuario', async () => {
  try {
    let capturedUrl = ''
    let capturedInit: RequestInit | undefined
    stubFetch((async (input, init) => {
      capturedUrl = String(input)
      capturedInit = init
      return new Response(JSON.stringify({ user: sampleUser }), { status: 200 })
    }) as typeof fetch)

    deepStrictEqual(await loginWithCredentials('conductor@example.test', 'clave-de-prueba'), sampleUser)
    strictEqual(capturedUrl, '/auth/login')
    strictEqual(capturedInit?.method, 'POST')
    strictEqual(
      new Headers(capturedInit?.headers).get('Content-Type'),
      'application/json',
    )
    strictEqual(
      capturedInit?.body,
      JSON.stringify({ email: 'conductor@example.test', password: 'clave-de-prueba' }),
    )

    stubFetch((async () =>
      new Response(JSON.stringify({ user: { username: 'conductor' } }), {
        status: 200,
      })) as typeof fetch)
    await rejects(loginWithCredentials('conductor@example.test', 'clave'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'invalid')
      return true
    })
  } finally {
    restoreFetch()
  }
})

test('loginErrorMessageOf distingue credenciales inválidas, correo sin verificar y cuenta desactivada', async () => {
  try {
    strictEqual(invalidCredentialsMessage, 'Correo o contraseña incorrectos')
    strictEqual(
      emailNotVerifiedMessage,
      'Debes verificar tu correo antes de iniciar sesión. Revisa tu bandeja de entrada.',
    )
    strictEqual(userDisabledMessage, 'Tu cuenta está desactivada. Contacta al administrador.')

    for (const [status, body, expected] of [
      [401, 'Invalid credentials', invalidCredentialsMessage],
      [400, 'Invalid credentials payload', invalidCredentialsMessage],
    ] as const) {
      stubFetch((async () =>
        new Response(JSON.stringify({ error: { message: body } }), {
          status,
        })) as typeof fetch)
      await rejects(loginWithCredentials('conductor@example.test', 'mal'), (error: unknown) => {
        ok(error instanceof RequestError)
        strictEqual(error.kind, 'http')
        strictEqual(error.status, status)
        strictEqual(loginErrorMessageOf(error), expected)
        return true
      })
    }

    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'Email not verified' } }), {
        status: 403,
      })) as typeof fetch)
    await rejects(loginWithCredentials('conductor@example.test', 'clave'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'http')
      strictEqual(error.status, 403)
      strictEqual(loginErrorMessageOf(error), emailNotVerifiedMessage)
      return true
    })

    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'User is disabled' } }), {
        status: 403,
      })) as typeof fetch)
    await rejects(loginWithCredentials('conductor@example.test', 'clave'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'http')
      strictEqual(error.status, 403)
      strictEqual(loginErrorMessageOf(error), userDisabledMessage)
      return true
    })

    stubFetch((async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch)
    await rejects(loginWithCredentials('conductor@example.test', 'clave'), (error: unknown) => {
      strictEqual(loginErrorMessageOf(error), 'No pudimos iniciar sesión. Inténtalo de nuevo.')
      return true
    })
    strictEqual(
      loginErrorMessageOf(new RequestError('offline', 'offline')),
      offlineMessage,
    )
    strictEqual(
      loginErrorMessageOf(new RequestError('timeout', 'timeout')),
      timeoutMessage,
    )
  } finally {
    restoreFetch()
  }
})

test('requestPasswordReset llama POST /auth/forgot-password y clasifica sus fallos', async () => {
  try {
    let capturedUrl = ''
    let capturedInit: RequestInit | undefined
    stubFetch((async (input, init) => {
      capturedUrl = String(input)
      capturedInit = init
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as typeof fetch)

    strictEqual(await requestPasswordReset('conductor@example.test'), undefined)
    strictEqual(capturedUrl, '/auth/forgot-password')
    strictEqual(capturedInit?.method, 'POST')
    strictEqual(
      new Headers(capturedInit?.headers).get('Content-Type'),
      'application/json',
    )
    strictEqual(capturedInit?.body, JSON.stringify({ email: 'conductor@example.test' }))

    stubFetch((async () =>
      new Response(JSON.stringify({ ok: false }), { status: 200 })) as typeof fetch)
    await rejects(requestPasswordReset('conductor@example.test'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'invalid')
      return true
    })

    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'Email service is not configured' } }), {
        status: 503,
      })) as typeof fetch)
    await rejects(requestPasswordReset('conductor@example.test'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'http')
      strictEqual(error.status, 503)
      strictEqual(
        forgotPasswordErrorMessageOf(error),
        'El servicio de correo no está configurado. Inténtalo más tarde.',
      )
      return true
    })

    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'Invalid email payload' } }), {
        status: 400,
      })) as typeof fetch)
    await rejects(requestPasswordReset('no-es-correo'), (error: unknown) => {
      strictEqual(forgotPasswordErrorMessageOf(error), 'Ingresa un correo válido.')
      return true
    })

    stubFetch((async () => new Response('', { status: 500 })) as typeof fetch)
    await rejects(requestPasswordReset('conductor@example.test'), (error: unknown) => {
      strictEqual(
        forgotPasswordErrorMessageOf(error),
        'No pudimos enviar la solicitud. Inténtalo de nuevo.',
      )
      return true
    })
    strictEqual(
      forgotPasswordErrorMessageOf(new RequestError('offline', 'offline')),
      offlineMessage,
    )
    strictEqual(
      forgotPasswordErrorMessageOf(new RequestError('timeout', 'timeout')),
      timeoutMessage,
    )
  } finally {
    restoreFetch()
  }
})

test('resetPassword llama POST /auth/reset-password y clasifica token y contraseña', async () => {
  try {
    let capturedUrl = ''
    let capturedInit: RequestInit | undefined
    stubFetch((async (input, init) => {
      capturedUrl = String(input)
      capturedInit = init
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as typeof fetch)

    strictEqual(
      await resetPassword('token-1', 'nueva-clave-segura'),
      undefined,
    )
    strictEqual(capturedUrl, '/auth/reset-password')
    strictEqual(capturedInit?.method, 'POST')
    strictEqual(capturedInit?.body, JSON.stringify({ token: 'token-1', password: 'nueva-clave-segura' }))

    stubFetch((async () =>
      new Response(JSON.stringify({ ok: 'no' }), { status: 200 })) as typeof fetch)
    await rejects(resetPassword('token-1', 'nueva-clave-segura'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'invalid')
      return true
    })

    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'Invalid or expired reset token' } }), {
        status: 400,
      })) as typeof fetch)
    await rejects(resetPassword('token-malo', 'nueva-clave-segura'), (error: unknown) => {
      strictEqual(
        resetPasswordErrorMessageOf(error),
        'El enlace para restablecer la contraseña no es válido o expiró. Solicita uno nuevo.',
      )
      return true
    })

    stubFetch((async () =>
      new Response(
        JSON.stringify({ error: { message: 'Password must be between 8 and 128 characters' } }),
        { status: 400 },
      )) as typeof fetch)
    await rejects(resetPassword('token-1', 'corta'), (error: unknown) => {
      strictEqual(
        resetPasswordErrorMessageOf(error),
        'La contraseña debe tener entre 8 y 128 caracteres.',
      )
      return true
    })

    stubFetch((async () => new Response('', { status: 500 })) as typeof fetch)
    await rejects(resetPassword('token-1', 'nueva-clave-segura'), (error: unknown) => {
      strictEqual(
        resetPasswordErrorMessageOf(error),
        'No pudimos restablecer la contraseña. Inténtalo de nuevo.',
      )
      return true
    })
    strictEqual(
      resetPasswordErrorMessageOf(new RequestError('offline', 'offline')),
      offlineMessage,
    )
    strictEqual(
      resetPasswordErrorMessageOf(new RequestError('timeout', 'timeout')),
      timeoutMessage,
    )
  } finally {
    restoreFetch()
  }
})

test('verifyEmail llama POST /auth/verify-email y clasifica sus fallos', async () => {
  try {
    let capturedUrl = ''
    let capturedInit: RequestInit | undefined
    stubFetch((async (input, init) => {
      capturedUrl = String(input)
      capturedInit = init
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as typeof fetch)

    strictEqual(await verifyEmail('token-1'), undefined)
    strictEqual(capturedUrl, '/auth/verify-email')
    strictEqual(capturedInit?.method, 'POST')
    strictEqual(capturedInit?.body, JSON.stringify({ token: 'token-1' }))

    stubFetch((async () => new Response(JSON.stringify({}), { status: 200 })) as typeof fetch)
    await rejects(verifyEmail('token-1'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'invalid')
      return true
    })

    stubFetch((async () =>
      new Response(
        JSON.stringify({ error: { message: 'Invalid or expired verification token' } }),
        { status: 400 },
      )) as typeof fetch)
    await rejects(verifyEmail('token-malo'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'http')
      strictEqual(error.status, 400)
      strictEqual(
        verifyEmailErrorMessageOf(error),
        'El enlace de verificación no es válido o expiró. Pide al administrador que te envíe uno nuevo.',
      )
      return true
    })

    stubFetch((async () => new Response('', { status: 500 })) as typeof fetch)
    await rejects(verifyEmail('token-1'), (error: unknown) => {
      strictEqual(
        verifyEmailErrorMessageOf(error),
        'No pudimos verificar tu correo. Inténtalo de nuevo.',
      )
      return true
    })
    strictEqual(
      verifyEmailErrorMessageOf(new RequestError('offline', 'offline')),
      offlineMessage,
    )
    strictEqual(
      verifyEmailErrorMessageOf(new RequestError('timeout', 'timeout')),
      timeoutMessage,
    )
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
    strictEqual(logoutErrorMessageOf(new RequestError('timeout', 'timeout')), timeoutMessage)
    strictEqual(logoutErrorMessageOf(new RequestError('offline', 'offline')), offlineMessage)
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
        return new Response(JSON.stringify({ user: sampleUser }), { status: 200 })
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
    await loginWithCredentials('conductor@example.test', 'clave-de-prueba')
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

test('un restablecimiento exitoso también invalida 401 en vuelo anteriores', async () => {
  try {
    let notifications = 0
    setUnauthorizedHandler(() => {
      notifications += 1
    })
    const gate = deferred()
    let tripRequests = 0
    stubFetch((async (input) => {
      if (String(input) === '/auth/reset-password') {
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
    await resetPassword('token-1', 'nueva-clave-segura')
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
