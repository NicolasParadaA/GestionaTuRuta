import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { eq, sql } from 'drizzle-orm'
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { verifyPassword } from 'better-auth/crypto'
import { createApp } from '../../src/app.js'
import type { MailMessage, Mailer } from '../../src/features/auth/mailer.js'
import { authUsers } from '../../src/features/auth/schema.js'
import { parseDatabaseEnv } from '../../src/shared/env.js'
import { createDatabaseClient, createPostgresOptions } from '../../src/shared/postgresConfig.js'
import {
  TEST_AUTH_BASE_URL,
  TEST_AUTH_EMAIL,
  TEST_AUTH_PASSWORD,
  TEST_AUTH_SESSION_SECRET,
  TEST_AUTH_USER_ID,
  TEST_AUTH_USER_NAME,
  createCapturedMailer,
  loginTestUser,
  seedTestUser,
} from '../support/auth.js'
import { createTestDatabase } from '../support/testDatabase.js'
import { startTestServer } from '../support/testServer.js'

const ADMIN_ID = 'test-admin-users-api'
const ADMIN_NAME = 'Administrador'
const ADMIN_EMAIL = 'admin-users@example.test'
const ADMIN_PASSWORD = 'clave-admin-users-123'

const NOT_AUTHENTICATED = { error: { message: 'Not authenticated' } }
const FORBIDDEN = { error: { message: 'Forbidden' } }
const NOT_FOUND = { error: { message: 'Not Found' } }
const USER_NOT_FOUND = { error: { message: 'User not found' } }
const INVALID_USER_PAYLOAD = { error: { message: 'Invalid user payload' } }
const INVALID_PASSWORD_PAYLOAD = { error: { message: 'Invalid password payload' } }
const DUPLICATE_EMAIL = {
  error: { message: 'An account with this email already exists' },
}
const EMAIL_NOT_CONFIGURED = {
  error: { message: 'Email service is not configured' },
}
const VERIFICATION_SEND_FAILED = {
  error: { message: 'Could not send verification email' },
}
const CANNOT_DEACTIVATE_SELF = {
  error: { message: 'Cannot deactivate your own account' },
}
const EMAIL_ALREADY_VERIFIED = {
  error: { message: 'Email is already verified' },
}

const ADMIN_ERROR_HEADER = 'X-Admin-Users-Error-Code'

function assertAdminErrorCode(response: Response, code: string): void {
  assert.equal(response.headers.get(ADMIN_ERROR_HEADER), code)
}

function testEnv(): NodeJS.ProcessEnv {
  return {
    AUTH_SESSION_SECRET: TEST_AUTH_SESSION_SECRET,
    AUTH_BASE_URL: TEST_AUTH_BASE_URL,
    NODE_ENV: 'test',
  }
}

interface SetupOptions {
  mailer?: Mailer | null
  seed?: (database: PostgresJsDatabase) => Promise<void>
}

async function setupAdminApp(t: TestContext, options: SetupOptions = {}) {
  const testDatabase = await createTestDatabase('test_admin_users_api')
  if (options.seed !== undefined) await options.seed(testDatabase.database)
  await seedTestUser(testDatabase.database, {
    id: ADMIN_ID,
    name: ADMIN_NAME,
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
    role: 'admin',
  })

  const captured = createCapturedMailer()
  const mailer = options.mailer === null ? undefined : (options.mailer ?? captured.mailer)
  const app = createApp(testDatabase.database, {
    ...(mailer === undefined ? {} : { mailer }),
    env: testEnv(),
  })
  const server = await startTestServer(app)
  t.after(async () => {
    await server.close()
    await testDatabase.drop()
  })

  const adminCookie = await loginTestUser(server.baseUrl, ADMIN_EMAIL, ADMIN_PASSWORD)
  return {
    baseUrl: server.baseUrl,
    database: testDatabase.database,
    adminCookie,
    captured,
  }
}

function withCookie(cookie?: string): Record<string, string> {
  return cookie === undefined ? {} : { Cookie: cookie }
}

async function getJson(baseUrl: string, path: string, cookie?: string): Promise<Response> {
  return fetch(`${baseUrl}${path}`, { headers: withCookie(cookie) })
}

async function postJson(
  baseUrl: string,
  path: string,
  body: unknown,
  cookie?: string,
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...withCookie(cookie),
    },
    body: JSON.stringify(body),
  })
}

async function login(
  baseUrl: string,
  email: string,
  password: string,
): Promise<Response> {
  return fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
}

function cookiePairFrom(response: Response): string {
  const setCookies = response.headers.getSetCookie?.() ?? []
  const value = setCookies[0] ?? response.headers.get('set-cookie')
  assert.ok(value)
  const pair = value.split(';')[0]
  assert.ok(pair)
  return pair
}

async function countSessions(database: PostgresJsDatabase, userId: string): Promise<number> {
  const result = (await database.execute(
    sql`select count(*)::int as count from auth_sessions where user_id = ${userId}`,
  )) as unknown as Array<{ count: number | string }>
  return Number(result[0]?.count ?? 0)
}

async function usersByEmail(
  database: PostgresJsDatabase,
  email: string,
) {
  return database.select().from(authUsers).where(eq(authUsers.email, email))
}

async function countUsers(database: PostgresJsDatabase): Promise<number> {
  const result = (await database.execute(
    sql`select count(*)::int as count from auth_users`,
  )) as unknown as Array<{ count: number | string }>
  return Number(result[0]?.count ?? 0)
}

async function setCreatedAt(
  database: PostgresJsDatabase,
  userId: string,
  isoDate: string,
): Promise<void> {
  await database
    .update(authUsers)
    .set({ createdAt: new Date(isoDate) })
    .where(eq(authUsers.id, userId))
}

function extractVerificationToken(text: string): string {
  const match = text.match(/\/verificar-correo\?token=([^\s]+)/u)
  assert.ok(match, `missing verification link in mail: ${text}`)
  return decodeURIComponent(match[1] ?? '')
}

function createControlledMailer(): {
  messages: MailMessage[]
  failNext: () => void
  mailer: Mailer
} {
  const messages: MailMessage[] = []
  let shouldFail = false
  return {
    messages,
    failNext: () => {
      shouldFail = true
    },
    mailer: {
      configured: true,
      async send(message: MailMessage): Promise<void> {
        if (shouldFail) {
          shouldFail = false
          throw new Error('SMTP down')
        }
        messages.push(message)
      },
    },
  }
}

test('todos los endpoints exigen sesión y rol admin', async (t) => {
  const { baseUrl, database, adminCookie, captured } = await setupAdminApp(t)
  const initialUserCount = await countUsers(database)

  const endpoints: Array<{ path: string; method: string; body?: unknown }> = [
    { method: 'GET', path: '/admin/users' },
    {
      method: 'POST',
      path: '/admin/users',
      body: {
        name: 'Nuevo',
        email: 'nuevo@example.test',
        password: 'clave-nueva-123',
      },
    },
    { method: 'POST', path: `/admin/users/${TEST_AUTH_USER_ID}/deactivate` },
    { method: 'POST', path: `/admin/users/${TEST_AUTH_USER_ID}/reactivate` },
    {
      method: 'POST',
      path: `/admin/users/${TEST_AUTH_USER_ID}/reset-password`,
      body: { password: 'otra-clave-123' },
    },
    { method: 'POST', path: `/admin/users/${TEST_AUTH_USER_ID}/resend-verification` },
  ]

  for (const endpoint of endpoints) {
    const unauth = await fetch(`${baseUrl}${endpoint.path}`, {
      method: endpoint.method,
      ...(endpoint.body === undefined
        ? {}
        : {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(endpoint.body),
          }),
    })
    assert.equal(unauth.status, 401, `${endpoint.method} ${endpoint.path} unauth`)
    assert.deepStrictEqual(await unauth.json(), NOT_AUTHENTICATED)
  }

  const userCookie = await loginTestUser(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
  for (const endpoint of endpoints) {
    const response = await fetch(`${baseUrl}${endpoint.path}`, {
      method: endpoint.method,
      headers: {
        ...withCookie(userCookie),
        ...(endpoint.body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(endpoint.body === undefined ? {} : { body: JSON.stringify(endpoint.body) }),
    })
    assert.equal(response.status, 403, `${endpoint.method} ${endpoint.path} non-admin`)
    assertAdminErrorCode(response, 'forbidden')
    assert.deepStrictEqual(await response.json(), FORBIDDEN)
  }

  assert.equal(captured.messages.length, 0)
  assert.equal(await countUsers(database), initialUserCount)
  assert.deepStrictEqual(await usersByEmail(database, 'nuevo@example.test'), [])

  const remove = await fetch(`${baseUrl}/admin/users/${TEST_AUTH_USER_ID}`, {
    method: 'DELETE',
    headers: withCookie(adminCookie),
  })
  assert.equal(remove.status, 404)
  assert.deepStrictEqual(await remove.json(), NOT_FOUND)
  assert.equal((await usersByEmail(database, TEST_AUTH_EMAIL)).length, 1)
})

test('GET /admin/users devuelve forma exacta, orden createdAt DESC e id ASC y disabled según ban activo', async (t) => {
  const extras = [
    { id: 'aaa-tie', name: 'Empate A', email: 'aaa@example.test', banned: true },
    {
      id: 'expired-ban',
      name: 'Ban Vencido',
      email: 'expired@example.test',
      banned: true,
      banExpires: new Date('2020-01-01T00:00:00.000Z'),
    },
    { id: 'oldest', name: 'Antiguo', email: 'oldest@example.test', banned: false },
  ]

  const { baseUrl, database, adminCookie } = await setupAdminApp(t, {
    seed: async (db) => {
      for (const extra of extras) {
        await seedTestUser(db, {
          id: extra.id,
          name: extra.name,
          email: extra.email,
          role: 'user',
          banned: extra.banned,
          ...(extra.banExpires === undefined ? {} : { banExpires: extra.banExpires }),
        })
      }
    },
  })

  await setCreatedAt(database, ADMIN_ID, '2026-01-04T00:00:00.000Z')
  await setCreatedAt(database, 'expired-ban', '2026-01-03T00:00:00.000Z')
  await setCreatedAt(database, 'aaa-tie', '2026-01-02T00:00:00.000Z')
  await setCreatedAt(database, TEST_AUTH_USER_ID, '2026-01-02T00:00:00.000Z')
  await setCreatedAt(database, 'oldest', '2026-01-01T00:00:00.000Z')

  const response = await getJson(baseUrl, '/admin/users', adminCookie)
  assert.equal(response.status, 200)
  assert.deepStrictEqual(await response.json(), {
    users: [
      {
        id: ADMIN_ID,
        name: ADMIN_NAME,
        email: ADMIN_EMAIL,
        role: 'admin',
        emailVerified: true,
        disabled: false,
        createdAt: '2026-01-04T00:00:00.000Z',
      },
      {
        id: 'expired-ban',
        name: 'Ban Vencido',
        email: 'expired@example.test',
        role: 'user',
        emailVerified: true,
        disabled: false,
        createdAt: '2026-01-03T00:00:00.000Z',
      },
      {
        id: 'aaa-tie',
        name: 'Empate A',
        email: 'aaa@example.test',
        role: 'user',
        emailVerified: true,
        disabled: true,
        createdAt: '2026-01-02T00:00:00.000Z',
      },
      {
        id: TEST_AUTH_USER_ID,
        name: TEST_AUTH_USER_NAME,
        email: TEST_AUTH_EMAIL,
        role: 'user',
        emailVerified: true,
        disabled: false,
        createdAt: '2026-01-02T00:00:00.000Z',
      },
      {
        id: 'oldest',
        name: 'Antiguo',
        email: 'oldest@example.test',
        role: 'user',
        emailVerified: true,
        disabled: false,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  })
})

test('POST /admin/users crea usuario verificado por correo, evita escalamiento y valida payload/duplicados', async (t) => {
  const { baseUrl, database, adminCookie, captured } = await setupAdminApp(t)
  const password = 'clave-nueva-123'

  const createdResponse = await postJson(
    baseUrl,
    '/admin/users',
    {
      name: '  Nueva Persona  ',
      email: '  NUEVA@Example.TEST  ',
      password,
      role: 'admin',
    },
    adminCookie,
  )
  assert.equal(createdResponse.status, 201)
  const createdBodyText = await createdResponse.clone().text()
  assert.equal(createdBodyText.includes(password), false)
  const createdBody = (await createdResponse.json()) as {
    user: Record<string, unknown>
  }
  const created = createdBody.user
  assert.equal(typeof created.id, 'string')
  assert.ok((created.id as string).length > 0)
  assert.equal(typeof created.createdAt, 'string')
  assert.equal(
    new Date(created.createdAt as string).toISOString(),
    created.createdAt as string,
  )
  assert.deepStrictEqual(created, {
    id: created.id,
    name: 'Nueva Persona',
    email: 'nueva@example.test',
    role: 'user',
    emailVerified: false,
    disabled: false,
    createdAt: created.createdAt,
  })

  const storedRows = await usersByEmail(database, 'nueva@example.test')
  assert.equal(storedRows.length, 1)
  assert.equal(storedRows[0]?.role, 'user')
  assert.equal(storedRows[0]?.emailVerified, false)
  const accountRows = (await database.execute(
    sql`select password from auth_accounts where user_id = ${created.id as string}`,
  )) as unknown as Array<{ password: string }>
  const storedHash = accountRows[0]?.password
  assert.ok(storedHash)
  assert.notEqual(storedHash, password)
  assert.equal(await verifyPassword({ hash: storedHash, password }), true)

  assert.equal(captured.messages.length, 1)
  const message = captured.messages[0]
  assert.ok(message)
  assert.equal(message.to, 'nueva@example.test')
  assert.match(message.subject, /Verifica/i)
  assert.ok(message.text.includes(`${TEST_AUTH_BASE_URL}/verificar-correo?token=`))
  assert.equal(message.text.includes(password), false)
  const token = extractVerificationToken(message.text)

  const beforeVerify = await login(baseUrl, 'nueva@example.test', password)
  assert.equal(beforeVerify.status, 403)
  assert.deepStrictEqual(await beforeVerify.json(), {
    error: { message: 'Email not verified' },
  })
  assert.equal(beforeVerify.headers.get('set-cookie'), null)

  const verified = await postJson(baseUrl, '/auth/verify-email', { token })
  assert.equal(verified.status, 200)
  assert.deepStrictEqual(await verified.json(), { ok: true })

  const signedIn = await login(baseUrl, 'nueva@example.test', password)
  assert.equal(signedIn.status, 200)
  assert.deepStrictEqual(await signedIn.json(), {
    user: {
      id: created.id,
      name: 'Nueva Persona',
      email: 'nueva@example.test',
      role: 'user',
      emailVerified: true,
    },
  })

  const duplicate = await postJson(
    baseUrl,
    '/admin/users',
    {
      name: 'Duplicada',
      email: 'NUEVA@example.test',
      password: 'otra-clave-123',
    },
    adminCookie,
  )
  assert.equal(duplicate.status, 409)
  assertAdminErrorCode(duplicate, 'email_taken')
  assert.deepStrictEqual(await duplicate.json(), DUPLICATE_EMAIL)
  assert.equal(captured.messages.length, 1)

  const boundary = await postJson(
    baseUrl,
    '/admin/users',
    {
      name: 'x'.repeat(100),
      email: 'borde@example.test',
      password: '12345678',
    },
    adminCookie,
  )
  assert.equal(boundary.status, 201)
  assert.equal(((await boundary.json()) as { user: { name: string } }).user.name.length, 100)
  assert.equal(captured.messages.length, 2)

  const countAfterValidCreates = await countUsers(database)
  const invalidBodies: unknown[] = [
    {},
    [],
    { name: 'Sin Correo', password: 'clave-valida-123' },
    { name: 'Sin Clave', email: 'sin-clave@example.test' },
    { name: '', email: 'vacio@example.test', password: 'clave-valida-123' },
    { name: '   ', email: 'espacios@example.test', password: 'clave-valida-123' },
    { name: 'x'.repeat(101), email: 'largo@example.test', password: 'clave-valida-123' },
    { name: 'Correo Malo', email: 'no-es-correo', password: 'clave-valida-123' },
    { name: 'Correo Numero', email: 123, password: 'clave-valida-123' },
    { name: 'Clave Corta', email: 'corta@example.test', password: '1234567' },
    {
      name: 'Clave Larga',
      email: 'larga@example.test',
      password: 'x'.repeat(129),
    },
    { name: 'Clave Numero', email: 'numero@example.test', password: 12345678 },
  ]
  for (const body of invalidBodies) {
    const response = await postJson(baseUrl, '/admin/users', body, adminCookie)
    assert.equal(response.status, 400)
    assertAdminErrorCode(response, 'invalid_user_payload')
    assert.deepStrictEqual(await response.json(), INVALID_USER_PAYLOAD)
  }
  assert.equal(captured.messages.length, 2)
  assert.equal(await countUsers(database), countAfterValidCreates)
})

test('deactivate/reactivate bloquea login, revoca todas las sesiones y es idempotente', async (t) => {
  const { baseUrl, database, adminCookie } = await setupAdminApp(t)

  const firstLogin = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
  assert.equal(firstLogin.status, 200)
  const firstCookie = cookiePairFrom(firstLogin)
  const secondLogin = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
  assert.equal(secondLogin.status, 200)
  const secondCookie = cookiePairFrom(secondLogin)
  assert.equal(await countSessions(database, TEST_AUTH_USER_ID), 2)

  const stillWorks = await getJson(baseUrl, '/trips', firstCookie)
  assert.equal(stillWorks.status, 200)

  const selfDeactivate = await postJson(
    baseUrl,
    `/admin/users/${ADMIN_ID}/deactivate`,
    {},
    adminCookie,
  )
  assert.equal(selfDeactivate.status, 400)
  assertAdminErrorCode(selfDeactivate, 'self_deactivation_forbidden')
  assert.deepStrictEqual(await selfDeactivate.json(), CANNOT_DEACTIVATE_SELF)

  const unknownDeactivate = await postJson(
    baseUrl,
    '/admin/users/no-existe/deactivate',
    {},
    adminCookie,
  )
  assert.equal(unknownDeactivate.status, 404)
  assertAdminErrorCode(unknownDeactivate, 'user_not_found')
  assert.deepStrictEqual(await unknownDeactivate.json(), USER_NOT_FOUND)

  const deactivated = await postJson(
    baseUrl,
    `/admin/users/${TEST_AUTH_USER_ID}/deactivate`,
    {},
    adminCookie,
  )
  assert.equal(deactivated.status, 200)
  const deactivatedBody = (await deactivated.json()) as {
    user: Record<string, unknown>
  }
  assert.equal(deactivatedBody.user.id, TEST_AUTH_USER_ID)
  assert.equal(deactivatedBody.user.name, TEST_AUTH_USER_NAME)
  assert.equal(deactivatedBody.user.email, TEST_AUTH_EMAIL)
  assert.equal(deactivatedBody.user.role, 'user')
  assert.equal(deactivatedBody.user.emailVerified, true)
  assert.equal(deactivatedBody.user.disabled, true)
  assert.equal(typeof deactivatedBody.user.createdAt, 'string')

  assert.equal(await countSessions(database, TEST_AUTH_USER_ID), 0)
  for (const cookie of [firstCookie, secondCookie]) {
    const trips = await getJson(baseUrl, '/trips', cookie)
    assert.equal(trips.status, 401)
    assert.deepStrictEqual(await trips.json(), NOT_AUTHENTICATED)
    const me = await getJson(baseUrl, '/auth/me', cookie)
    assert.equal(me.status, 401)
  }

  const bannedLogin = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
  assert.equal(bannedLogin.status, 403)
  assert.deepStrictEqual(await bannedLogin.json(), {
    error: { message: 'User is disabled' },
  })
  assert.equal(bannedLogin.headers.get('set-cookie'), null)

  const deactivatedAgain = await postJson(
    baseUrl,
    `/admin/users/${TEST_AUTH_USER_ID}/deactivate`,
    {},
    adminCookie,
  )
  assert.equal(deactivatedAgain.status, 200)
  assert.equal(
    ((await deactivatedAgain.json()) as { user: { disabled: boolean } }).user.disabled,
    true,
  )

  const unknownReactivate = await postJson(
    baseUrl,
    '/admin/users/no-existe/reactivate',
    {},
    adminCookie,
  )
  assert.equal(unknownReactivate.status, 404)
  assertAdminErrorCode(unknownReactivate, 'user_not_found')
  assert.deepStrictEqual(await unknownReactivate.json(), USER_NOT_FOUND)

  const reactivated = await postJson(
    baseUrl,
    `/admin/users/${TEST_AUTH_USER_ID}/reactivate`,
    {},
    adminCookie,
  )
  assert.equal(reactivated.status, 200)
  const reactivatedBody = (await reactivated.json()) as {
    user: Record<string, unknown>
  }
  assert.equal(reactivatedBody.user.id, TEST_AUTH_USER_ID)
  assert.equal(reactivatedBody.user.disabled, false)
  assert.equal(typeof reactivatedBody.user.createdAt, 'string')

  const reactivatedAgain = await postJson(
    baseUrl,
    `/admin/users/${TEST_AUTH_USER_ID}/reactivate`,
    {},
    adminCookie,
  )
  assert.equal(reactivatedAgain.status, 200)
  assert.equal(
    ((await reactivatedAgain.json()) as { user: { disabled: boolean } }).user.disabled,
    false,
  )

  const newLogin = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
  assert.equal(newLogin.status, 200)
  const newCookie = cookiePairFrom(newLogin)
  const tripsAfter = await getJson(baseUrl, '/trips', newCookie)
  assert.equal(tripsAfter.status, 200)
  assert.deepStrictEqual(await tripsAfter.json(), [])

  for (const oldCookie of [firstCookie, secondCookie]) {
    const oldTrips = await getJson(baseUrl, '/trips', oldCookie)
    assert.equal(oldTrips.status, 401)
  }
})

test('reset-password valida payload, cambia la clave y revoca todas las sesiones', async (t) => {
  const { baseUrl, database, adminCookie } = await setupAdminApp(t)

  const targetLogin = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
  assert.equal(targetLogin.status, 200)
  const oldCookie = cookiePairFrom(targetLogin)
  assert.equal(await countSessions(database, TEST_AUTH_USER_ID), 1)

  const invalidBodies: unknown[] = [
    {},
    [],
    { password: 'corta' },
    { password: 'x'.repeat(129) },
    { password: 12345678 },
    { password: null },
  ]
  for (const body of invalidBodies) {
    const response = await postJson(
      baseUrl,
      `/admin/users/${TEST_AUTH_USER_ID}/reset-password`,
      body,
      adminCookie,
    )
    assert.equal(response.status, 400)
    assertAdminErrorCode(response, 'invalid_password_payload')
    assert.deepStrictEqual(await response.json(), INVALID_PASSWORD_PAYLOAD)
  }
  assert.equal((await getJson(baseUrl, '/trips', oldCookie)).status, 200)

  const unknown = await postJson(
    baseUrl,
    '/admin/users/no-existe/reset-password',
    { password: 'nueva-clave-123' },
    adminCookie,
  )
  assert.equal(unknown.status, 404)
  assertAdminErrorCode(unknown, 'user_not_found')
  assert.deepStrictEqual(await unknown.json(), USER_NOT_FOUND)

  const newPassword = 'nueva-clave-123'
  const reset = await postJson(
    baseUrl,
    `/admin/users/${TEST_AUTH_USER_ID}/reset-password`,
    { password: newPassword },
    adminCookie,
  )
  assert.equal(reset.status, 200)
  const resetText = await reset.clone().text()
  assert.equal(resetText.includes(newPassword), false)
  assert.deepStrictEqual(await reset.json(), { ok: true })

  assert.equal(await countSessions(database, TEST_AUTH_USER_ID), 0)
  const revoked = await getJson(baseUrl, '/trips', oldCookie)
  assert.equal(revoked.status, 401)
  assert.deepStrictEqual(await revoked.json(), NOT_AUTHENTICATED)

  const oldPasswordLogin = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
  assert.equal(oldPasswordLogin.status, 401)
  assert.deepStrictEqual(await oldPasswordLogin.json(), {
    error: { message: 'Invalid credentials' },
  })

  const newPasswordLogin = await login(baseUrl, TEST_AUTH_EMAIL, newPassword)
  assert.equal(newPasswordLogin.status, 200)
  assert.deepStrictEqual(await newPasswordLogin.json(), {
    user: {
      id: TEST_AUTH_USER_ID,
      name: TEST_AUTH_USER_NAME,
      email: TEST_AUTH_EMAIL,
      role: 'user',
      emailVerified: true,
    },
  })
})

test('reset-password no cambia la clave si falla la revocación de sesiones', async (t) => {
  const { baseUrl, database, adminCookie } = await setupAdminApp(t)
  const targetLogin = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
  assert.equal(targetLogin.status, 200)
  const oldCookie = cookiePairFrom(targetLogin)
  try {
    await database.execute(sql`
      create or replace function fail_session_delete() returns trigger
      language plpgsql as $$ begin raise exception 'session revocation failed'; end $$
    `)
    await database.execute(sql`
      create trigger fail_session_delete before delete on auth_sessions
      for each row execute function fail_session_delete()
    `)

    const newPassword = 'nueva-clave-123'
    const reset = await postJson(
      baseUrl,
      `/admin/users/${TEST_AUTH_USER_ID}/reset-password`,
      { password: newPassword },
      adminCookie,
    )
    assert.equal(reset.status, 500)
    assertAdminErrorCode(reset, 'unexpected_error')
    assert.deepStrictEqual(await reset.json(), {
      error: { message: 'Internal Server Error' },
    })
    assert.equal(await countSessions(database, TEST_AUTH_USER_ID), 1)
    assert.equal((await getJson(baseUrl, '/trips', oldCookie)).status, 200)

    const oldPasswordLogin = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
    assert.equal(oldPasswordLogin.status, 200)
    const newPasswordLogin = await login(baseUrl, TEST_AUTH_EMAIL, newPassword)
    assert.equal(newPasswordLogin.status, 401)
    assert.deepStrictEqual(await newPasswordLogin.json(), {
      error: { message: 'Invalid credentials' },
    })
  } finally {
    await database.execute(sql`drop trigger if exists fail_session_delete on auth_sessions`)
    await database.execute(sql`drop function if exists fail_session_delete()`)
  }
})

test('reset-password no cambia la clave ni revoca sesiones si falla la actualización de contraseña', async (t) => {
  const { baseUrl, database, adminCookie } = await setupAdminApp(t)
  const targetLogin = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
  assert.equal(targetLogin.status, 200)
  const oldCookie = cookiePairFrom(targetLogin)
  assert.equal(await countSessions(database, TEST_AUTH_USER_ID), 1)
  try {
    await database.execute(sql`
      create or replace function fail_account_update() returns trigger
      language plpgsql as $$ begin raise exception 'password update failed'; end $$
    `)
    await database.execute(sql`
      create trigger fail_account_update before update on auth_accounts
      for each row execute function fail_account_update()
    `)

    const newPassword = 'nueva-clave-123'
    const reset = await postJson(
      baseUrl,
      `/admin/users/${TEST_AUTH_USER_ID}/reset-password`,
      { password: newPassword },
      adminCookie,
    )
    assert.equal(reset.status, 500)
    assertAdminErrorCode(reset, 'unexpected_error')
    assert.deepStrictEqual(await reset.json(), {
      error: { message: 'Internal Server Error' },
    })
    assert.equal(await countSessions(database, TEST_AUTH_USER_ID), 1)
    assert.equal((await getJson(baseUrl, '/trips', oldCookie)).status, 200)

    const oldPasswordLogin = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
    assert.equal(oldPasswordLogin.status, 200)
    const newPasswordLogin = await login(baseUrl, TEST_AUTH_EMAIL, newPassword)
    assert.equal(newPasswordLogin.status, 401)
    assert.deepStrictEqual(await newPasswordLogin.json(), {
      error: { message: 'Invalid credentials' },
    })
  } finally {
    await database.execute(sql`drop trigger if exists fail_account_update on auth_accounts`)
    await database.execute(sql`drop function if exists fail_account_update()`)
  }
})

test('reset-password y un login en vuelo se serializan y el login no deja sesión viva', async (t) => {
  const LOCK_A = 918273
  const LOCK_B = 564738
  const testDatabase = await createTestDatabase('test_admin_reset_login_race')
  const schemaRows = (await testDatabase.database.execute(
    sql`select current_schema() as schema`,
  )) as unknown as Array<{ schema?: unknown }>
  const schema = schemaRows[0]?.schema
  assert.ok(typeof schema === 'string' && schema !== '')
  const dbEnv = parseDatabaseEnv({ ...process.env, NODE_ENV: 'test' })
  const appClient = postgres(dbEnv.DATABASE_URL, {
    ...createPostgresOptions(dbEnv, { max: 4, onnotice: () => {} }),
    connection: { search_path: `"${schema.replaceAll('"', '""')}"` },
  })
  const appDatabase = drizzle(appClient)
  await seedTestUser(appDatabase, {
    id: ADMIN_ID,
    name: ADMIN_NAME,
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
    role: 'admin',
  })
  const app = createApp(appDatabase, { env: testEnv() })
  const server = await startTestServer(app)
  const locker = createDatabaseClient(dbEnv, { max: 1, onnotice: () => {} })
  t.after(async () => {
    await server.close()
    await locker.end({ timeout: 5 })
    await appClient.end({ timeout: 5 })
    await testDatabase.drop()
  })
  const adminCookie = await loginTestUser(server.baseUrl, ADMIN_EMAIL, ADMIN_PASSWORD)

  let loginPromise: Promise<Response> | undefined
  try {
    await testDatabase.database.execute(sql`
      create or replace function block_admin_session_insert() returns trigger
      language plpgsql as $$ begin perform pg_advisory_xact_lock(918273, 564738); return new; end $$
    `)
    await testDatabase.database.execute(sql`
      create trigger block_admin_session_insert before insert on auth_sessions
      for each row execute function block_admin_session_insert()
    `)
    await locker.unsafe('select pg_advisory_lock(918273, 564738)')
    loginPromise = login(server.baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)

    const deadline = Date.now() + 5000
    let blocked = false
    while (!blocked && Date.now() < deadline) {
      const rows = (await testDatabase.database.execute(sql`
        select count(*)::int as count from pg_locks
        where locktype = 'advisory' and not granted
          and classid = ${LOCK_A} and objid = ${LOCK_B}
      `)) as unknown as Array<{ count?: unknown }>
      blocked = Number(rows[0]?.count ?? 0) > 0
      if (!blocked) await new Promise((resolve) => setTimeout(resolve, 10))
    }
    assert.equal(blocked, true, 'el login quedó bloqueado antes de insertar la sesión')

    const newPassword = 'nueva-clave-race-123'
    const reset = await postJson(
      server.baseUrl,
      `/admin/users/${TEST_AUTH_USER_ID}/reset-password`,
      { password: newPassword },
      adminCookie,
    )
    assert.equal(reset.status, 200)
    assert.deepStrictEqual(await reset.json(), { ok: true })

    await locker.unsafe('select pg_advisory_unlock(918273, 564738)')
    const racedLogin = await loginPromise
    loginPromise = undefined
    assert.equal(racedLogin.status, 401)
    assert.deepStrictEqual(await racedLogin.json(), {
      error: { message: 'Invalid credentials' },
    })
    assert.equal(racedLogin.headers.get('set-cookie'), null)
    assert.equal(await countSessions(testDatabase.database, TEST_AUTH_USER_ID), 0)

    const oldLogin = await login(server.baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
    assert.equal(oldLogin.status, 401)
    const newLogin = await login(server.baseUrl, TEST_AUTH_EMAIL, newPassword)
    assert.equal(newLogin.status, 200)
  } finally {
    await locker.unsafe('select pg_advisory_unlock(918273, 564738)').catch(() => undefined)
    if (loginPromise !== undefined) await loginPromise.catch(() => undefined)
    await testDatabase.database.execute(sql`drop trigger if exists block_admin_session_insert on auth_sessions`)
    await testDatabase.database.execute(sql`drop function if exists block_admin_session_insert()`)
  }
})

test('resend-verification maneja desconocidos, verificados y envía un token que completa la verificación', async (t) => {
  const unverifiedEmail = 'pendiente@example.test'
  const unverifiedId = 'unverified-resend'
  const unverifiedPassword = 'clave-pendiente-123'
  const { baseUrl, database, adminCookie, captured } = await setupAdminApp(t, {
    seed: async (db) => {
      await seedTestUser(db, {
        id: unverifiedId,
        name: 'Pendiente',
        email: unverifiedEmail,
        password: unverifiedPassword,
        emailVerified: false,
      })
    },
  })

  const unknown = await postJson(
    baseUrl,
    '/admin/users/no-existe/resend-verification',
    {},
    adminCookie,
  )
  assert.equal(unknown.status, 404)
  assertAdminErrorCode(unknown, 'user_not_found')
  assert.deepStrictEqual(await unknown.json(), USER_NOT_FOUND)

  const verified = await postJson(
    baseUrl,
    `/admin/users/${TEST_AUTH_USER_ID}/resend-verification`,
    {},
    adminCookie,
  )
  assert.equal(verified.status, 400)
  assertAdminErrorCode(verified, 'email_already_verified')
  assert.deepStrictEqual(await verified.json(), EMAIL_ALREADY_VERIFIED)
  assert.equal(captured.messages.length, 0)

  const resent = await postJson(
    baseUrl,
    `/admin/users/${unverifiedId}/resend-verification`,
    {},
    adminCookie,
  )
  assert.equal(resent.status, 200)
  assert.deepStrictEqual(await resent.json(), { ok: true })
  assert.equal(captured.messages.length, 1)
  const message = captured.messages[0]
  assert.ok(message)
  assert.equal(message.to, unverifiedEmail)
  assert.ok(message.text.includes(`${TEST_AUTH_BASE_URL}/verificar-correo?token=`))
  const token = extractVerificationToken(message.text)

  const verifyResponse = await postJson(baseUrl, '/auth/verify-email', { token })
  assert.equal(verifyResponse.status, 200)
  assert.deepStrictEqual(await verifyResponse.json(), { ok: true })
  const verifiedLogin = await login(baseUrl, unverifiedEmail, unverifiedPassword)
  assert.equal(verifiedLogin.status, 200)
  assert.deepStrictEqual(await verifiedLogin.json(), {
    user: {
      id: unverifiedId,
      name: 'Pendiente',
      email: unverifiedEmail,
      role: 'user',
      emailVerified: true,
    },
  })
  assert.equal((await usersByEmail(database, unverifiedEmail))[0]?.emailVerified, true)

  const afterVerified = await postJson(
    baseUrl,
    `/admin/users/${unverifiedId}/resend-verification`,
    {},
    adminCookie,
  )
  assert.equal(afterVerified.status, 400)
  assertAdminErrorCode(afterVerified, 'email_already_verified')
  assert.deepStrictEqual(await afterVerified.json(), EMAIL_ALREADY_VERIFIED)
  assert.equal(captured.messages.length, 1)
})

test('sin SMTP configurado crear y reenviar verificación fallan con 503 sin crear cuentas', async (t) => {
  const unverifiedEmail = 'sin-smtp@example.test'
  const { baseUrl, database, adminCookie } = await setupAdminApp(t, {
    mailer: null,
    seed: async (db) => {
      await seedTestUser(db, {
        id: 'sin-smtp-user',
        name: 'Sin SMTP',
        email: unverifiedEmail,
        emailVerified: false,
      })
    },
  })

  const create = await postJson(
    baseUrl,
    '/admin/users',
    {
      name: 'No Se Crea',
      email: 'no-crear@example.test',
      password: 'clave-nueva-123',
    },
    adminCookie,
  )
  assert.equal(create.status, 503)
  assertAdminErrorCode(create, 'mail_not_configured')
  assert.deepStrictEqual(await create.json(), EMAIL_NOT_CONFIGURED)
  assert.deepStrictEqual(await usersByEmail(database, 'no-crear@example.test'), [])

  const resend = await postJson(
    baseUrl,
    '/admin/users/sin-smtp-user/resend-verification',
    {},
    adminCookie,
  )
  assert.equal(resend.status, 503)
  assertAdminErrorCode(resend, 'mail_not_configured')
  assert.deepStrictEqual(await resend.json(), EMAIL_NOT_CONFIGURED)
})

test('fallo de envío tras crear limpia el usuario para reintentar y responde 502 seguro', async (t) => {
  const controlled = createControlledMailer()
  const unverifiedEmail = 'reintento-resend@example.test'
  const { baseUrl, database, adminCookie } = await setupAdminApp(t, {
    mailer: controlled.mailer,
    seed: async (db) => {
      await seedTestUser(db, {
        id: 'reintento-resend-user',
        name: 'Reenvío',
        email: unverifiedEmail,
        emailVerified: false,
      })
    },
  })

  const email = 'reintento@example.test'
  const password = 'clave-reintento-123'
  controlled.failNext()
  const failedCreate = await postJson(
    baseUrl,
    '/admin/users',
    { name: 'Reintento', email, password },
    adminCookie,
  )
  assert.equal(failedCreate.status, 502)
  assertAdminErrorCode(failedCreate, 'mail_send_failed')
  const failedText = await failedCreate.clone().text()
  assert.equal(failedText.includes(password), false)
  assert.equal(failedText.includes('token'), false)
  assert.equal(failedText.includes('SMTP down'), false)
  assert.deepStrictEqual(await failedCreate.json(), VERIFICATION_SEND_FAILED)
  assert.deepStrictEqual(await usersByEmail(database, email), [])
  assert.equal(controlled.messages.length, 0)

  const retriedCreate = await postJson(
    baseUrl,
    '/admin/users',
    { name: 'Reintento', email, password },
    adminCookie,
  )
  assert.equal(retriedCreate.status, 201)
  const created = ((await retriedCreate.json()) as { user: { id: string } }).user
  assert.equal((await usersByEmail(database, email)).length, 1)
  assert.equal(controlled.messages.length, 1)

  controlled.failNext()
  const failedResend = await postJson(
    baseUrl,
    '/admin/users/reintento-resend-user/resend-verification',
    {},
    adminCookie,
  )
  assert.equal(failedResend.status, 502)
  assertAdminErrorCode(failedResend, 'mail_send_failed')
  const failedResendText = await failedResend.clone().text()
  assert.equal(failedResendText.includes('SMTP down'), false)
  assert.equal(failedResendText.includes('token'), false)
  assert.deepStrictEqual(await failedResend.json(), VERIFICATION_SEND_FAILED)
  assert.equal((await usersByEmail(database, unverifiedEmail)).length, 1)
  assert.equal(controlled.messages.length, 1)

  const successfulResend = await postJson(
    baseUrl,
    '/admin/users/reintento-resend-user/resend-verification',
    {},
    adminCookie,
  )
  assert.equal(successfulResend.status, 200)
  assert.deepStrictEqual(await successfulResend.json(), { ok: true })
  assert.equal(controlled.messages.length, 2)
})

test('un admin gestiona cuentas pero no puede leer ni modificar fletes ajenos', async (t) => {
  const { baseUrl, adminCookie } = await setupAdminApp(t)
  const userCookie = await loginTestUser(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)

  const trip = {
    id: 'flete-solo-dueno',
    updatedAt: '2026-03-14T10:00:00.000Z',
    date: '2026-03-14',
    deliveryDate: null,
    freightValue: null,
    guide: 'GR-4821',
    origin: 'Rosario',
    destination: 'Cordoba',
    product: 'Soja',
    weight: 1250.5,
    startOdometer: 104200.25,
    endOdometer: 104518.75,
    departure: '08:15',
    arrival: '13:40',
    notes: 'Descarga en playa 3',
    finished: false,
    fuelLoads: [],
    advances: [],
  }
  const createdTrip = await fetch(`${baseUrl}/trips`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: userCookie },
    body: JSON.stringify(trip),
  })
  assert.equal(createdTrip.status, 201)
  assert.deepStrictEqual(await createdTrip.json(), trip)

  const createdExpense = await fetch(`${baseUrl}/expenses`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Cookie: userCookie },
    body: JSON.stringify({
      expenses: [
        {
          id: 'gasto-solo-dueno',
          tripId: trip.id,
          date: '2026-03-14',
          concept: 'Gasto propio',
          amount: 1000,
          category: 'other',
          needsReview: false,
        },
      ],
    }),
  })
  assert.equal(createdExpense.status, 200)

  const adminTrips = await getJson(baseUrl, '/trips', adminCookie)
  assert.equal(adminTrips.status, 200)
  assert.deepStrictEqual(await adminTrips.json(), [])

  const adminExpenses = await getJson(baseUrl, '/expenses', adminCookie)
  assert.equal(adminExpenses.status, 200)
  assert.deepStrictEqual(await adminExpenses.json(), [])

  const forbiddenCalls = [
    await getJson(baseUrl, `/trips/${trip.id}`, adminCookie),
    await fetch(`${baseUrl}/trips/${trip.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ ...trip, notes: 'Intento admin' }),
    }),
    await fetch(`${baseUrl}/trips/${trip.id}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    }),
    await fetch(`${baseUrl}/trips/${trip.id}/expenses`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ expenses: [] }),
    }),
  ]
  for (const response of forbiddenCalls) {
    assert.equal(response.status, 404)
    assert.deepStrictEqual(await response.json(), {
      error: { message: 'Trip not found' },
    })
  }

  const ownerTrips = await getJson(baseUrl, '/trips', userCookie)
  assert.equal(ownerTrips.status, 200)
  assert.deepStrictEqual(await ownerTrips.json(), [trip])
  const ownerExpenses = await getJson(baseUrl, '/expenses', userCookie)
  assert.equal(ownerExpenses.status, 200)
  const ownerExpensesBody = (await ownerExpenses.json()) as Array<{ id: string }>
  assert.deepStrictEqual(
    ownerExpensesBody.map((expense) => expense.id),
    ['gasto-solo-dueno'],
  )

  const adminList = await getJson(baseUrl, '/admin/users', adminCookie)
  assert.equal(adminList.status, 200)
})
