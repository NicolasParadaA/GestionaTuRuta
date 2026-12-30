import { deepStrictEqual, match, ok, rejects, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  destinations,
  destinationsForUser,
} from '../../src/app/navigation'
import {
  adminUsersEndpoints,
  createAdminUser,
  deactivateAdminUser,
  listAdminUsersFromApi,
  reactivateAdminUser,
  resendAdminUserVerification,
  resetAdminUserPassword,
} from '../../src/features/users/data/adminUsersApi'
import {
  AdminUsersHttpError,
  adminUsersErrorCodes,
  adminUsersErrorMessageOf,
  adminUsersSuccessMessages,
  createUserFailureKindOf,
  createUserReconcileFailedMessage,
  createUserUncertainMessage,
  normalizeAdminUsersErrorCode,
} from '../../src/features/users/data/adminUsersErrors'
import { runCreateUserAttempt } from '../../src/features/users/data/createUserAttempt'
import {
  actionsForUser,
  canAccessAdminUsers,
  formatCreatedAt,
  invalidEmailMessage,
  invalidNameMessage,
  invalidPasswordMessage,
  longNameMessage,
  passwordHintMessage,
  passwordMaxLength,
  passwordMinLength,
  resendVerificationStateOf,
  roleLabelOf,
  userNameMaxLength,
  userStatusOf,
  validateNewUserInput,
  validatePassword,
  type AdminUser,
} from '../../src/features/users/domain/adminUsers'
import { RequestError } from '../../src/shared/api/errors'
import { isAdminRole } from '../../src/shared/lib/roles'
import {
  setUnauthorizedHandler,
  type UnauthorizedHandler,
} from '../../src/shared/api/sessionEvents'

const realFetch = globalThis.fetch

const adminUser: AdminUser = {
  id: 'user-admin',
  name: 'Administradora',
  email: 'admin@example.test',
  role: 'admin',
  emailVerified: true,
  disabled: false,
  createdAt: '2026-05-14T12:00:00.000Z',
}

const regularUser: AdminUser = {
  id: 'user-regular',
  name: 'Conductor',
  email: 'conductor@example.test',
  role: 'user',
  emailVerified: false,
  disabled: false,
  createdAt: '2026-05-15T12:00:00.000Z',
}

function stubFetch(implementation: typeof fetch): void {
  globalThis.fetch = implementation
}

function restoreFetch(): void {
  globalThis.fetch = realFetch
  setUnauthorizedHandler(null)
}

const httpError = (status: number, message = 'fallo'): RequestError =>
  new RequestError('http', message, { status })

const codedHttpError = (status: number, code: string, message = 'arbitrary English prose'): RequestError =>
  new AdminUsersHttpError(message, { status, code })

test('el guard admin y las etiquetas de rol y estado derivan de la sesión y del usuario', () => {
  ok(isAdminRole('admin'))
  strictEqual(isAdminRole('user'), false)
  strictEqual(isAdminRole(undefined), false)

  ok(canAccessAdminUsers({ role: 'admin' }))
  strictEqual(canAccessAdminUsers({ role: 'user' }), false)
  strictEqual(canAccessAdminUsers(null), false)

  strictEqual(roleLabelOf('admin'), 'Administrador')
  strictEqual(roleLabelOf('user'), 'Usuario')

  deepStrictEqual(userStatusOf({ disabled: false, emailVerified: true }), {
    label: 'Activo',
    pendingVerification: false,
  })
  deepStrictEqual(userStatusOf({ disabled: true, emailVerified: false }), {
    label: 'Inactivo',
    pendingVerification: true,
  })
})

test('actionsForUser bloquea acciones peligrosas sobre la fila propia y muestra las que aplican', () => {
  deepStrictEqual(actionsForUser(adminUser, adminUser.id), {
    isSelf: true,
    statusAction: null,
    canResetPassword: false,
    canResendVerification: false,
  })

  deepStrictEqual(actionsForUser(regularUser, adminUser.id), {
    isSelf: false,
    statusAction: 'deactivate',
    canResetPassword: true,
    canResendVerification: true,
  })

  deepStrictEqual(
    actionsForUser({ ...regularUser, disabled: true, emailVerified: true }, adminUser.id),
    {
      isSelf: false,
      statusAction: 'reactivate',
      canResetPassword: true,
      canResendVerification: false,
    },
  )
})

test('validateNewUserInput valida nombre, correo y contraseña con mensajes es-CL', () => {
  strictEqual(userNameMaxLength, 100)
  strictEqual(passwordMinLength, 8)
  strictEqual(passwordMaxLength, 128)
  strictEqual(invalidNameMessage, 'Ingresa el nombre del usuario.')
  strictEqual(longNameMessage, 'El nombre no puede superar los 100 caracteres.')
  strictEqual(invalidEmailMessage, 'Ingresa un correo válido.')
  strictEqual(
    invalidPasswordMessage,
    'La contraseña debe tener entre 8 y 128 caracteres.',
  )
  strictEqual(
    invalidPasswordMessage,
    `La contraseña debe tener entre ${passwordMinLength} y ${passwordMaxLength} caracteres.`,
  )
  strictEqual(passwordHintMessage, 'Mínimo 8 caracteres.')
  strictEqual(passwordHintMessage, `Mínimo ${passwordMinLength} caracteres.`)

  deepStrictEqual(
    validateNewUserInput({
      name: '  Ana  ',
      email: ' ana@example.test ',
      password: '12345678',
    }),
    {
      ok: true,
      value: { name: 'Ana', email: 'ana@example.test', password: '12345678' },
    },
  )
  deepStrictEqual(
    validateNewUserInput({ name: '   ', email: 'ana@example.test', password: '12345678' }),
    { ok: false, message: invalidNameMessage },
  )
  deepStrictEqual(
    validateNewUserInput({
      name: 'a'.repeat(101),
      email: 'ana@example.test',
      password: '12345678',
    }),
    { ok: false, message: longNameMessage },
  )
  deepStrictEqual(
    validateNewUserInput({ name: 'Ana', email: 'ana', password: '12345678' }),
    { ok: false, message: invalidEmailMessage },
  )
  deepStrictEqual(
    validateNewUserInput({ name: 'Ana', email: 'ana@example.test', password: '1234567' }),
    { ok: false, message: invalidPasswordMessage },
  )
  deepStrictEqual(
    validateNewUserInput({
      name: 'Ana',
      email: 'ana@example.test',
      password: 'a'.repeat(129),
    }),
    { ok: false, message: invalidPasswordMessage },
  )

  deepStrictEqual(validatePassword('12345678'), { ok: true, value: '12345678' })
  strictEqual(validatePassword('a'.repeat(128)).ok, true)
  strictEqual(validatePassword('1234567').ok, false)
  strictEqual(validatePassword('a'.repeat(129)).ok, false)
})

test('formatCreatedAt muestra una fecha es-CL legible o vacío si es inválida', () => {
  strictEqual(formatCreatedAt('no-es-fecha'), '')
  const label = formatCreatedAt('2026-05-14T12:00:00.000Z')
  match(label, /2026/u)
  match(label, /mayo/u)
})

test('destinationsForUser agrega Usuarios solo a la navegación del administrador', () => {
  deepStrictEqual(destinations, [
    { to: '/', label: 'Menú inicio', icon: 'pi-home' },
    { to: '/fletes', label: 'Ver mis fletes', icon: 'pi-truck' },
    { to: '/gastos', label: 'Ver mis gastos', icon: 'pi-receipt' },
    { to: '/creditos', label: 'Créditos', icon: 'pi-credit-card' },
    { to: '/utilidad', label: 'Utilidad', icon: 'pi-chart-line' },
  ])
  const adminDestinations = destinationsForUser({ role: 'admin' })
  strictEqual(adminDestinations.length, destinations.length + 1)
  deepStrictEqual(adminDestinations[adminDestinations.length - 1], {
    to: '/usuarios',
    label: 'Usuarios',
    icon: 'pi-users',
  })
  deepStrictEqual(destinationsForUser({ role: 'user' }), destinations)
  deepStrictEqual(destinationsForUser(null), destinations)
})

test('adminUsersErrorMessageOf traduce los errores HTTP y de conexión a copias es-CL', () => {
  strictEqual(adminUsersSuccessMessages.created, 'Usuario creado. Se envió un correo de verificación.')
  strictEqual(
    adminUsersSuccessMessages.passwordReset,
    'Contraseña restablecida. Se cerraron las sesiones del usuario.',
  )

  strictEqual(
    adminUsersErrorMessageOf(httpError(409), 'create'),
    'Ya existe una cuenta con este correo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(httpError(503), 'create'),
    'El servicio de correo no está configurado. Inténtalo más tarde.',
  )
  strictEqual(
    adminUsersErrorMessageOf(httpError(502), 'create'),
    'No pudimos enviar el correo de verificación. Inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(httpError(400), 'create'),
    'Revisa los datos ingresados e inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(httpError(403), 'create'),
    'No tienes permisos para administrar usuarios.',
  )
  strictEqual(
    adminUsersErrorMessageOf(httpError(401), 'deactivate'),
    'Tu sesión expiró. Inicia sesión nuevamente.',
  )
  strictEqual(
    adminUsersErrorMessageOf(
      codedHttpError(400, adminUsersErrorCodes.selfDeactivationForbidden),
      'deactivate',
    ),
    'No puedes desactivar tu propia cuenta.',
  )
  strictEqual(
    adminUsersErrorMessageOf(
      httpError(400, 'Failed: Cannot deactivate your own account'),
      'deactivate',
    ),
    'No pudimos desactivar al usuario. Inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(httpError(404), 'reactivate'),
    'El usuario ya no existe. Recarga la lista.',
  )
  strictEqual(
    adminUsersErrorMessageOf(
      codedHttpError(400, adminUsersErrorCodes.invalidPasswordPayload),
      'resetPassword',
    ),
    'La contraseña debe tener entre 8 y 128 caracteres.',
  )
  strictEqual(
    adminUsersErrorMessageOf(httpError(400), 'resetPassword'),
    'No pudimos restablecer la contraseña. Inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(
      codedHttpError(400, adminUsersErrorCodes.emailAlreadyVerified),
      'resendVerification',
    ),
    'El correo de este usuario ya está verificado.',
  )
  strictEqual(
    adminUsersErrorMessageOf(httpError(400, 'Failed: Email is already verified'), 'resendVerification'),
    'No pudimos reenviar la verificación. Inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(httpError(502), 'resendVerification'),
    'No pudimos enviar el correo de verificación. Inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(httpError(503), 'resendVerification'),
    'El servicio de correo no está configurado. Inténtalo más tarde.',
  )
  strictEqual(
    adminUsersErrorMessageOf(new RequestError('offline', 'x'), 'create'),
    'Sin conexión. Revisa tu internet e inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(new RequestError('timeout', 'x'), 'create'),
    'La API tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(new Error('boom'), 'create'),
    'No pudimos crear el usuario. Inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(new Error('boom'), 'deactivate'),
    'No pudimos desactivar al usuario. Inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(new Error('boom'), 'reactivate'),
    'No pudimos reactivar al usuario. Inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(new Error('boom'), 'resetPassword'),
    'No pudimos restablecer la contraseña. Inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(new Error('boom'), 'resendVerification'),
    'No pudimos reenviar la verificación. Inténtalo de nuevo.',
  )
})

test('adminUsersErrorMessageOf clasifica por código estable y tolera códigos desconocidos o ausentes', () => {
  strictEqual(
    adminUsersErrorMessageOf(codedHttpError(400, adminUsersErrorCodes.invalidUserPayload), 'create'),
    'Revisa los datos ingresados e inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(codedHttpError(409, adminUsersErrorCodes.emailTaken), 'create'),
    'Ya existe una cuenta con este correo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(codedHttpError(503, adminUsersErrorCodes.mailNotConfigured), 'create'),
    'El servicio de correo no está configurado. Inténtalo más tarde.',
  )
  strictEqual(
    adminUsersErrorMessageOf(codedHttpError(502, adminUsersErrorCodes.mailSendFailed), 'create'),
    'No pudimos enviar el correo de verificación. Inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(codedHttpError(404, adminUsersErrorCodes.userNotFound), 'reactivate'),
    'El usuario ya no existe. Recarga la lista.',
  )
  strictEqual(
    adminUsersErrorMessageOf(codedHttpError(403, adminUsersErrorCodes.forbidden), 'deactivate'),
    'No tienes permisos para administrar usuarios.',
  )
  strictEqual(
    adminUsersErrorMessageOf(codedHttpError(400, 'unknown_future_code'), 'resetPassword'),
    'No pudimos restablecer la contraseña. Inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(
      new AdminUsersHttpError('arbitrary prose', { status: 400, code: null }),
      'resetPassword',
    ),
    'No pudimos restablecer la contraseña. Inténtalo de nuevo.',
  )
  strictEqual(
    adminUsersErrorMessageOf(
      codedHttpError(400, adminUsersErrorCodes.invalidPasswordPayload),
      'resetPassword',
    ),
    invalidPasswordMessage,
  )
})

test('normalizeAdminUsersErrorCode conserva códigos futuros desconocidos sin cerrar la unión', () => {
  strictEqual(normalizeAdminUsersErrorCode(null), null)
  strictEqual(normalizeAdminUsersErrorCode(undefined), null)
  strictEqual(normalizeAdminUsersErrorCode('   '), null)
  strictEqual(normalizeAdminUsersErrorCode('  Unknown_Future_Code \n'), 'unknown_future_code')
  strictEqual(
    new AdminUsersHttpError('x', { status: 400, code: ' FUTURE_CODE ' }).code,
    'future_code',
  )
})

test('resendVerificationStateOf bloquea y marca pendiente solo según el lock global', () => {
  deepStrictEqual(resendVerificationStateOf('user-a', null), {
    disabled: false,
    pending: false,
  })
  deepStrictEqual(resendVerificationStateOf('user-a', 'user-a'), {
    disabled: true,
    pending: true,
  })
  deepStrictEqual(resendVerificationStateOf('user-b', 'user-a'), {
    disabled: true,
    pending: false,
  })
})

test('createUserFailureKindOf separa fallos definitivos de resultados ambiguos', () => {
  strictEqual(createUserFailureKindOf(httpError(400)), 'definitive')
  strictEqual(createUserFailureKindOf(httpError(403)), 'definitive')
  strictEqual(createUserFailureKindOf(httpError(409)), 'definitive')
  strictEqual(createUserFailureKindOf(httpError(503)), 'definitive')
  strictEqual(
    createUserFailureKindOf(codedHttpError(503, adminUsersErrorCodes.mailNotConfigured)),
    'definitive',
  )
  strictEqual(
    createUserFailureKindOf(codedHttpError(502, adminUsersErrorCodes.mailSendFailed)),
    'definitive',
  )
  strictEqual(createUserFailureKindOf(httpError(500)), 'ambiguous')
  strictEqual(
    createUserFailureKindOf(codedHttpError(500, 'unexpected_error')),
    'ambiguous',
  )
  strictEqual(createUserFailureKindOf(httpError(502)), 'ambiguous')
  strictEqual(createUserFailureKindOf(new RequestError('timeout', 'x')), 'ambiguous')
  strictEqual(createUserFailureKindOf(new RequestError('offline', 'x')), 'ambiguous')
  strictEqual(createUserFailureKindOf(new RequestError('network', 'x')), 'ambiguous')
  strictEqual(createUserFailureKindOf(new RequestError('invalid', 'x')), 'definitive')
  strictEqual(
    createUserUncertainMessage,
    'No pudimos confirmar si el usuario se creó. Actualizamos la lista; revisa antes de reintentar.',
  )
  strictEqual(
    createUserReconcileFailedMessage,
    'No pudimos confirmar si el usuario se creó ni actualizar la lista. Recarga la página antes de reintentar.',
  )
  strictEqual(
    adminUsersErrorMessageOf(
      codedHttpError(502, adminUsersErrorCodes.mailSendFailed),
      'create',
    ),
    'No pudimos enviar el correo de verificación. Inténtalo de nuevo.',
  )
})

test('runCreateUserAttempt no declara éxito si un fallo ambiguo coincide con un correo preexistente', async () => {
  const attemptedEmail = 'conductor@example.test'
  const preexisting = { ...regularUser, email: attemptedEmail }
  let reconcileCalls = 0

  const outcome = await runCreateUserAttempt(
    async () => {
      throw new RequestError('timeout', 'timeout')
    },
    async () => {
      reconcileCalls += 1
      return [adminUser, preexisting]
    },
  )

  strictEqual(reconcileCalls, 1)
  strictEqual(outcome.kind, 'error')
  if (outcome.kind !== 'error') throw new Error('expected error outcome')
  strictEqual(outcome.message, createUserUncertainMessage)
  strictEqual(outcome.retryBlocked, false)
})

test('runCreateUserAttempt mantiene incierto un alta recién creada sin verificación', async () => {
  const unverifiedCreated: AdminUser = {
    ...regularUser,
    id: 'user-new',
    email: 'nueva@example.test',
    emailVerified: false,
  }
  let reconcileCalls = 0

  const outcome = await runCreateUserAttempt(
    async () => {
      throw new RequestError('offline', 'offline')
    },
    async () => {
      reconcileCalls += 1
      return [adminUser, unverifiedCreated]
    },
  )

  strictEqual(reconcileCalls, 1)
  strictEqual(outcome.kind, 'error')
  if (outcome.kind !== 'error') throw new Error('expected error outcome')
  strictEqual(outcome.message, createUserUncertainMessage)
  strictEqual(outcome.retryBlocked, false)
})

test('runCreateUserAttempt bloquea el reintento si la reconciliación también falla', async () => {
  let reconcileCalls = 0

  const outcome = await runCreateUserAttempt(
    async () => {
      throw new RequestError('network', 'network')
    },
    async () => {
      reconcileCalls += 1
      throw new RequestError('offline', 'offline')
    },
  )

  strictEqual(reconcileCalls, 1)
  strictEqual(outcome.kind, 'error')
  if (outcome.kind !== 'error') throw new Error('expected error outcome')
  strictEqual(outcome.message, createUserReconcileFailedMessage)
  strictEqual(outcome.retryBlocked, true)
  ok(!outcome.message.includes('Actualizamos la lista'))
})

test('runCreateUserAttempt no reconcilia un 502 mail_send_failed definitivo', async () => {
  let reconcileCalls = 0

  const outcome = await runCreateUserAttempt(
    async () => {
      throw codedHttpError(
        502,
        adminUsersErrorCodes.mailSendFailed,
        'Could not send verification email',
      )
    },
    async () => {
      reconcileCalls += 1
      return []
    },
  )

  strictEqual(reconcileCalls, 0)
  strictEqual(outcome.kind, 'error')
  if (outcome.kind !== 'error') throw new Error('expected error outcome')
  strictEqual(
    outcome.message,
    'No pudimos enviar el correo de verificación. Inténtalo de nuevo.',
  )
  strictEqual(outcome.retryBlocked, false)
})

test('runCreateUserAttempt reconcilia un 500 ambiguo antes de mostrar el resultado incierto', async () => {
  let reconcileCalls = 0

  const outcome = await runCreateUserAttempt(
    async () => {
      throw httpError(500)
    },
    async () => {
      reconcileCalls += 1
      return [adminUser]
    },
  )

  strictEqual(reconcileCalls, 1)
  strictEqual(outcome.kind, 'error')
  if (outcome.kind !== 'error') throw new Error('expected error outcome')
  strictEqual(outcome.message, createUserUncertainMessage)
  strictEqual(outcome.retryBlocked, false)
})

test('runCreateUserAttempt cierra como éxito solo cuando la creación responde', async () => {
  let reconcileCalls = 0

  const outcome = await runCreateUserAttempt(
    async () => undefined,
    async () => {
      reconcileCalls += 1
      return []
    },
  )

  deepStrictEqual(outcome, { kind: 'created' })
  strictEqual(reconcileCalls, 0)
})

test('listAdminUsersFromApi lee GET /admin/users con cookies same-origin', async () => {
  try {
    let capturedUrl = ''
    let capturedInit: RequestInit | undefined
    stubFetch((async (input, init) => {
      capturedUrl = String(input)
      capturedInit = init
      return new Response(JSON.stringify({ users: [adminUser, regularUser] }), {
        status: 200,
      })
    }) as typeof fetch)

    deepStrictEqual(await listAdminUsersFromApi(), [adminUser, regularUser])
    strictEqual(capturedUrl, adminUsersEndpoints.list)
    strictEqual(capturedInit?.credentials, 'same-origin')
    strictEqual(new Headers(capturedInit?.headers).get('Accept'), 'application/json')

    stubFetch((async () =>
      new Response(JSON.stringify({ users: 'no-es-lista' }), { status: 200 })) as typeof fetch)
    await rejects(listAdminUsersFromApi(), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'invalid')
      return true
    })
  } finally {
    restoreFetch()
  }
})

test('listAdminUsersFromApi rechaza toda la lista si una cuenta no cumple el esquema', async () => {
  try {
    stubFetch((async () =>
      new Response(
        JSON.stringify({
          users: [adminUser, { ...regularUser, id: 42 }, regularUser],
        }),
        { status: 200 },
      )) as typeof fetch)

    await rejects(listAdminUsersFromApi(), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'invalid')
      return true
    })
  } finally {
    restoreFetch()
  }
})

test('createAdminUser envía nombre, correo y contraseña y lee el usuario creado', async () => {
  try {
    let capturedUrl = ''
    let capturedInit: RequestInit | undefined
    const createdUser = { ...regularUser, id: 'user-new' }
    stubFetch((async (input, init) => {
      capturedUrl = String(input)
      capturedInit = init
      return new Response(JSON.stringify({ user: createdUser }), { status: 201 })
    }) as typeof fetch)

    deepStrictEqual(
      await createAdminUser({
        name: '  Ana ',
        email: ' ana@example.test ',
        password: 'secreta123',
      }),
      createdUser,
    )
    strictEqual(capturedUrl, adminUsersEndpoints.create)
    strictEqual(capturedInit?.method, 'POST')
    strictEqual(capturedInit?.credentials, 'same-origin')
    strictEqual(
      new Headers(capturedInit?.headers).get('Content-Type'),
      'application/json',
    )
    strictEqual(
      capturedInit?.body,
      JSON.stringify({
        name: 'Ana',
        email: 'ana@example.test',
        password: 'secreta123',
      }),
    )

    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'An account with this email already exists' } }), {
        status: 409,
      })) as typeof fetch)
    await rejects(
      createAdminUser({ name: 'Ana', email: 'ana@example.test', password: 'secreta123' }),
      (error: unknown) => {
        ok(error instanceof RequestError)
        strictEqual(error.kind, 'http')
        strictEqual(error.status, 409)
        ok(error.message.includes('An account with this email already exists'))
        return true
      },
    )
  } finally {
    restoreFetch()
  }
})

test('deactivate y reactivate llaman al endpoint del usuario y leen {user}', async () => {
  try {
    const cases = [
      [deactivateAdminUser, 'deactivate'],
      [reactivateAdminUser, 'reactivate'],
    ] as const
    for (const [call, suffix] of cases) {
      let capturedUrl = ''
      let capturedInit: RequestInit | undefined
      stubFetch((async (input, init) => {
        capturedUrl = String(input)
        capturedInit = init
        return new Response(JSON.stringify({ user: regularUser }), { status: 200 })
      }) as typeof fetch)

      deepStrictEqual(await call('user/1'), regularUser)
      strictEqual(capturedUrl, `/admin/users/user%2F1/${suffix}`)
      strictEqual(capturedInit?.method, 'POST')
      strictEqual(capturedInit?.credentials, 'same-origin')
      strictEqual(capturedInit?.body, undefined)
    }
  } finally {
    restoreFetch()
  }
})

test('resetAdminUserPassword y resendAdminUserVerification usan sus endpoints y validan {ok:true}', async () => {
  try {
    let capturedUrl = ''
    let capturedInit: RequestInit | undefined
    stubFetch((async (input, init) => {
      capturedUrl = String(input)
      capturedInit = init
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as typeof fetch)

    strictEqual(await resetAdminUserPassword('user-2', 'nueva1234'), undefined)
    strictEqual(capturedUrl, '/admin/users/user-2/reset-password')
    strictEqual(capturedInit?.method, 'POST')
    strictEqual(capturedInit?.credentials, 'same-origin')
    strictEqual(capturedInit?.body, JSON.stringify({ password: 'nueva1234' }))

    stubFetch((async (input, init) => {
      capturedUrl = String(input)
      capturedInit = init
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as typeof fetch)

    strictEqual(await resendAdminUserVerification('user-2'), undefined)
    strictEqual(capturedUrl, '/admin/users/user-2/resend-verification')
    strictEqual(capturedInit?.method, 'POST')
    strictEqual(capturedInit?.credentials, 'same-origin')
    strictEqual(capturedInit?.body, undefined)

    stubFetch((async () =>
      new Response(JSON.stringify({ ok: false }), { status: 200 })) as typeof fetch)
    await rejects(resetAdminUserPassword('user-2', 'nueva1234'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'invalid')
      return true
    })
  } finally {
    restoreFetch()
  }
})

test('adminUsersApi conserva el código del encabezado y tolera su ausencia', async () => {
  try {
    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'Invalid password payload' } }), {
        status: 400,
        headers: { 'X-Admin-Users-Error-Code': 'invalid_password_payload' },
      })) as typeof fetch)

    await rejects(resetAdminUserPassword('user-2', 'corta'), (error: unknown) => {
      ok(error instanceof AdminUsersHttpError)
      strictEqual(error.status, 400)
      strictEqual(error.code, 'invalid_password_payload')
      return true
    })

    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'Bad request' } }), {
        status: 400,
      })) as typeof fetch)

    await rejects(resetAdminUserPassword('user-2', 'corta'), (error: unknown) => {
      ok(error instanceof AdminUsersHttpError)
      strictEqual(error.code, null)
      return true
    })
  } finally {
    restoreFetch()
  }
})

test('un 401 de /admin/users notifica la sesión vencida una sola vez', async () => {
  try {
    let calls = 0
    const handler: UnauthorizedHandler = () => {
      calls += 1
    }
    setUnauthorizedHandler(handler)
    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'Not authenticated' } }), {
        status: 401,
      })) as typeof fetch)

    await rejects(listAdminUsersFromApi(), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'http')
      strictEqual(error.status, 401)
      return true
    })
    strictEqual(calls, 1)
  } finally {
    restoreFetch()
  }
})
