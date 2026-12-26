import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { sql } from 'drizzle-orm'
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { createApp } from '../../src/app.js'
import { parseAuthEnv } from '../../src/features/auth/config.js'
import { createAuth } from '../../src/features/auth/server.js'
import type { Mailer } from '../../src/features/auth/mailer.js'
import { parseDatabaseEnv } from '../../src/shared/env.js'
import {
  createDatabaseClient,
  createPostgresOptions,
} from '../../src/shared/postgresConfig.js'
import {
  TEST_AUTH_BASE_URL,
  TEST_AUTH_EMAIL,
  TEST_AUTH_PASSWORD,
  TEST_AUTH_SESSION_SECRET,
  TEST_AUTH_USER_ID,
  TEST_AUTH_USER_NAME,
  createCapturedMailer,
  seedTestUser,
} from '../support/auth.js'
import { createTestDatabase } from '../support/testDatabase.js'
import { startTestServer } from '../support/testServer.js'

const EXPECTED_USER = {
  id: TEST_AUTH_USER_ID,
  name: TEST_AUTH_USER_NAME,
  email: TEST_AUTH_EMAIL,
  role: 'user',
  emailVerified: true,
}

function testEnv(
  overrides: Record<string, string | undefined> = {},
): NodeJS.ProcessEnv {
  return {
    AUTH_SESSION_SECRET: TEST_AUTH_SESSION_SECRET,
    AUTH_BASE_URL: TEST_AUTH_BASE_URL,
    NODE_ENV: 'test',
    ...overrides,
  }
}

interface SetupOptions {
  mailer?: Mailer | undefined
  env?: NodeJS.ProcessEnv | undefined
}

async function setupApp(t: TestContext, options: SetupOptions = {}) {
  const testDatabase = await createTestDatabase('test_auth_api')
  const app = createApp(testDatabase.database, {
    ...(options.mailer === undefined ? {} : { mailer: options.mailer }),
    env: options.env ?? testEnv(),
  })
  const server = await startTestServer(app)
  t.after(async () => {
    await server.close()
    await testDatabase.drop()
  })
  return { baseUrl: server.baseUrl, database: testDatabase.database }
}

function firstSetCookie(response: Response): string {
  const setCookies = response.headers.getSetCookie?.() ?? []
  const value = setCookies[0] ?? response.headers.get('set-cookie')
  assert.ok(value)
  return value
}

function cookiePairFrom(response: Response): string {
  const pair = firstSetCookie(response).split(';')[0]
  assert.ok(pair)
  return pair
}

async function login(
  baseUrl: string,
  email: string = TEST_AUTH_EMAIL,
  password: string = TEST_AUTH_PASSWORD,
): Promise<Response> {
  return fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
}

async function postJson(
  baseUrl: string,
  path: string,
  body: unknown,
): Promise<Response> {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function countSessions(
  database: PostgresJsDatabase,
  userId: string = TEST_AUTH_USER_ID,
): Promise<number> {
  const result = (await database.execute(
    sql`select count(*)::int as count from auth_sessions where user_id = ${userId}`,
  )) as unknown as Array<{ count: number | string }>
  return Number(result[0]?.count ?? 0)
}

async function myUser(database: PostgresJsDatabase, userId: string) {
  const result = (await database.execute(
    sql`select email_verified, role, banned from auth_users where id = ${userId}`,
  )) as unknown as Array<{ email_verified: boolean; role: string | null; banned: boolean | null }>
  return result[0]
}

function extractLinkToken(text: string, path: string): string {
  const match = text.match(new RegExp(`${path}\\?token=([^\\s]+)`))
  assert.ok(match, `missing link ${path} in mail: ${text}`)
  return decodeURIComponent(match[1] ?? '')
}

test('login, /auth/me y logout revocan solo la sesión actual en la base de datos', async (t) => {
  const { baseUrl, database } = await setupApp(t, {
    mailer: createCapturedMailer().mailer,
  })

  const loginResponse = await login(baseUrl)
  assert.equal(loginResponse.status, 200)
  assert.deepStrictEqual(await loginResponse.json(), { user: EXPECTED_USER })
  const setCookie = firstSetCookie(loginResponse)
  assert.match(setCookie, /HttpOnly/i)
  assert.match(setCookie, /SameSite=Lax/i)
  assert.match(setCookie, /Path=\//i)
  assert.equal(setCookie.includes('Secure'), false)
  assert.equal(setCookie.includes(TEST_AUTH_PASSWORD), false)
  const firstCookie = cookiePairFrom(loginResponse)
  const cookieName = firstCookie.split('=')[0]
  assert.ok(cookieName)
  assert.equal(await countSessions(database), 1)

  const me = await fetch(`${baseUrl}/auth/me`, {
    headers: { Cookie: firstCookie },
  })
  assert.equal(me.status, 200)
  assert.deepStrictEqual(await me.json(), { user: EXPECTED_USER })

  for (const headers of [
    {},
    { Cookie: `${cookieName}=token-invalido` },
    { Cookie: `${cookieName}=${firstCookie.slice(0, -1)}${firstCookie.endsWith('A') ? 'B' : 'A'}` },
  ]) {
    const response = await fetch(`${baseUrl}/auth/me`, { headers })
    assert.equal(response.status, 401)
    assert.deepStrictEqual(await response.json(), {
      error: { message: 'Not authenticated' },
    })
  }

  for (const request of [
    { method: 'GET', path: '/trips' },
    { method: 'POST', path: '/trips' },
    { method: 'GET', path: '/expenses' },
    { method: 'PUT', path: '/expenses' },
  ]) {
    const response = await fetch(`${baseUrl}${request.path}`, {
      method: request.method,
      headers: { 'Content-Type': 'application/json' },
      ...(request.method === 'POST' || request.method === 'PUT'
        ? { body: '{"invalido":' }
        : {}),
    })
    assert.equal(response.status, 401, `${request.method} ${request.path}`)
    assert.deepStrictEqual(await response.json(), {
      error: { message: 'Not authenticated' },
    })
  }

  const unaffected = await fetch(`${baseUrl}/trips`, {
    headers: { Cookie: firstCookie },
  })
  assert.equal(unaffected.status, 200)
  assert.deepStrictEqual(await unaffected.json(), [])

  const secondLogin = await login(baseUrl)
  assert.equal(secondLogin.status, 200)
  const secondCookie = cookiePairFrom(secondLogin)
  assert.equal(await countSessions(database), 2)

  const logout = await fetch(`${baseUrl}/auth/logout`, {
    method: 'POST',
    headers: { Cookie: firstCookie },
  })
  assert.equal(logout.status, 200)
  assert.deepStrictEqual(await logout.json(), { ok: true })
  const clearedCookie = firstSetCookie(logout)
  assert.ok(clearedCookie.startsWith(`${cookieName}=;`))
  assert.match(clearedCookie, /Max-Age=0/)
  assert.equal(await countSessions(database), 1)

  const revokedMe = await fetch(`${baseUrl}/auth/me`, {
    headers: { Cookie: firstCookie },
  })
  assert.equal(revokedMe.status, 401)
  const stillValid = await fetch(`${baseUrl}/auth/me`, {
    headers: { Cookie: secondCookie },
  })
  assert.equal(stillValid.status, 200)
  assert.deepStrictEqual(await stillValid.json(), { user: EXPECTED_USER })

  const logoutWithoutCookie = await fetch(`${baseUrl}/auth/logout`, {
    method: 'POST',
  })
  assert.equal(logoutWithoutCookie.status, 200)
  assert.deepStrictEqual(await logoutWithoutCookie.json(), { ok: true })
  assert.equal(await countSessions(database), 1)
})

test('login rechaza payloads inválidos, credenciales incorrectas y no expone signup público', async (t) => {
  const { baseUrl, database } = await setupApp(t)

  const invalidBodies: unknown[] = [
    {},
    { email: TEST_AUTH_EMAIL },
    { password: TEST_AUTH_PASSWORD },
    { email: 123, password: TEST_AUTH_PASSWORD },
    { email: TEST_AUTH_EMAIL, password: null },
    { email: 'no-es-correo', password: TEST_AUTH_PASSWORD },
    [],
  ]

  for (const body of invalidBodies) {
    const response = await postJson(baseUrl, '/auth/login', body)
    assert.equal(response.status, 400)
    assert.deepStrictEqual(await response.json(), {
      error: { message: 'Invalid credentials payload' },
    })
    assert.equal(response.headers.get('set-cookie'), null)
  }

  const withoutContentType = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ email: TEST_AUTH_EMAIL, password: TEST_AUTH_PASSWORD }),
  })
  assert.equal(withoutContentType.status, 400)
  assert.deepStrictEqual(await withoutContentType.json(), {
    error: { message: 'Invalid credentials payload' },
  })

  const malformedJson = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"email": ',
  })
  assert.equal(malformedJson.status, 400)
  assert.deepStrictEqual(await malformedJson.json(), {
    error: { message: 'Invalid credentials payload' },
  })

  for (const response of [
    await login(baseUrl, TEST_AUTH_EMAIL, 'contrasena-incorrecta'),
    await login(baseUrl, 'desconocido@example.test', TEST_AUTH_PASSWORD),
  ]) {
    assert.equal(response.status, 401)
    assert.deepStrictEqual(await response.json(), {
      error: { message: 'Invalid credentials' },
    })
    assert.equal(response.headers.get('set-cookie'), null)
  }

  const signup = await postJson(baseUrl, '/auth/sign-up/email', {
    email: 'nuevo@example.test',
    password: 'clave-nueva-123',
    name: 'Nuevo',
  })
  assert.equal(signup.status, 404)
  assert.deepStrictEqual(await signup.json(), {
    error: { message: 'Not Found' },
  })
  const nativeSignup = await postJson(baseUrl, '/api/auth/sign-up/email', {
    email: 'nuevo@example.test',
    password: 'clave-nueva-123',
    name: 'Nuevo',
  })
  assert.equal(nativeSignup.status, 404)
  assert.equal(await countSessions(database), 0)
})

test('una cuenta sin verificar no inicia sesión y el token de verificación activa la cuenta', async (t) => {
  const captured = createCapturedMailer()
  const { baseUrl, database } = await setupApp(t, { mailer: captured.mailer })
  const email = 'nuevo@example.test'
  const password = 'clave-nueva-123'
  const userId = 'unverified-user'
  await seedTestUser(database, {
    id: userId,
    name: 'Nuevo',
    email,
    password,
    emailVerified: false,
  })

  const rejected = await login(baseUrl, email, password)
  assert.equal(rejected.status, 403)
  assert.deepStrictEqual(await rejected.json(), {
    error: { message: 'Email not verified' },
  })
  assert.equal(rejected.headers.get('set-cookie'), null)
  assert.equal(await countSessions(database, userId), 0)

  const auth = createAuth(database, parseAuthEnv(testEnv()), {
    mailer: captured.mailer,
    nodeEnv: 'test',
  })
  await auth.api.sendVerificationEmail({
    body: { email },
    headers: new Headers(),
  })
  assert.equal(captured.messages.length, 1)
  const message = captured.messages[0]
  assert.ok(message)
  assert.match(message.subject, /Verifica/i)
  assert.equal(message.to, email)
  assert.match(message.text, /Verifica tu correo/i)
  assert.ok(message.text.includes(`${TEST_AUTH_BASE_URL}/verificar-correo?token=`))
  const token = extractLinkToken(message.text, '/verificar-correo')

  for (const body of [{ token: 'token-invalido' }, {}, { token: '' }]) {
    const invalid = await postJson(baseUrl, '/auth/verify-email', body)
    assert.equal(invalid.status, 400)
    assert.deepStrictEqual(await invalid.json(), {
      error: { message: 'Invalid or expired verification token' },
    })
  }

  const verified = await postJson(baseUrl, '/auth/verify-email', { token })
  assert.equal(verified.status, 200)
  assert.deepStrictEqual(await verified.json(), { ok: true })
  assert.equal((await myUser(database, userId))?.email_verified, true)

  const accepted = await login(baseUrl, email, password)
  assert.equal(accepted.status, 200)
  assert.deepStrictEqual(await accepted.json(), {
    user: {
      id: userId,
      name: 'Nuevo',
      email,
      role: 'user',
      emailVerified: true,
    },
  })
})

test('forgot/reset password no enumera cuentas, captura el correo y revoca todas las sesiones', async (t) => {
  const captured = createCapturedMailer()
  const { baseUrl, database } = await setupApp(t, { mailer: captured.mailer })

  const sessionResponse = await login(baseUrl)
  assert.equal(sessionResponse.status, 200)
  const oldCookie = cookiePairFrom(sessionResponse)
  assert.equal(await countSessions(database), 1)

  const existingRequest = await postJson(baseUrl, '/auth/forgot-password', {
    email: TEST_AUTH_EMAIL,
  })
  assert.equal(existingRequest.status, 200)
  assert.deepStrictEqual(await existingRequest.json(), { ok: true })
  assert.equal(captured.messages.length, 1)
  const message = captured.messages[0]
  assert.ok(message)
  assert.match(message.subject, /Restablece/i)
  assert.equal(message.to, TEST_AUTH_EMAIL)
  assert.match(message.text, /restablecer tu contraseña/i)
  assert.ok(message.text.includes(`${TEST_AUTH_BASE_URL}/restablecer?token=`))
  const token = extractLinkToken(message.text, '/restablecer')

  const unknownRequest = await postJson(baseUrl, '/auth/forgot-password', {
    email: 'no-existe@example.test',
  })
  assert.equal(unknownRequest.status, 200)
  assert.deepStrictEqual(await unknownRequest.json(), { ok: true })
  assert.equal(captured.messages.length, 1)

  const invalidEmail = await postJson(baseUrl, '/auth/forgot-password', {
    email: 'no-es-correo',
  })
  assert.equal(invalidEmail.status, 400)
  assert.deepStrictEqual(await invalidEmail.json(), {
    error: { message: 'Invalid email payload' },
  })

  const tooShort = await postJson(baseUrl, '/auth/reset-password', {
    token,
    password: 'corta',
  })
  assert.equal(tooShort.status, 400)
  assert.deepStrictEqual(await tooShort.json(), {
    error: { message: 'Password must be between 8 and 128 characters' },
  })

  const tooLong = await postJson(baseUrl, '/auth/reset-password', {
    token,
    password: 'x'.repeat(129),
  })
  assert.equal(tooLong.status, 400)
  assert.deepStrictEqual(await tooLong.json(), {
    error: { message: 'Password must be between 8 and 128 characters' },
  })

  const invalidToken = await postJson(baseUrl, '/auth/reset-password', {
    token: 'token-invalido',
    password: 'nueva-clave-segura',
  })
  assert.equal(invalidToken.status, 400)
  assert.deepStrictEqual(await invalidToken.json(), {
    error: { message: 'Invalid or expired reset token' },
  })
  assert.equal(await countSessions(database), 1)

  const newPassword = 'nueva-clave-segura'
  const reset = await postJson(baseUrl, '/auth/reset-password', {
    token,
    password: newPassword,
  })
  assert.equal(reset.status, 200)
  assert.deepStrictEqual(await reset.json(), { ok: true })
  assert.equal(await countSessions(database), 0)

  const oldSession = await fetch(`${baseUrl}/auth/me`, {
    headers: { Cookie: oldCookie },
  })
  assert.equal(oldSession.status, 401)
  const oldPassword = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
  assert.equal(oldPassword.status, 401)
  const newLogin = await login(baseUrl, TEST_AUTH_EMAIL, newPassword)
  assert.equal(newLogin.status, 200)

  const reusedToken = await postJson(baseUrl, '/auth/reset-password', {
    token,
    password: 'otra-clave-segura',
  })
  assert.equal(reusedToken.status, 400)
  assert.deepStrictEqual(await reusedToken.json(), {
    error: { message: 'Invalid or expired reset token' },
  })

  const secondRequest = await postJson(baseUrl, '/auth/forgot-password', {
    email: TEST_AUTH_EMAIL,
  })
  assert.equal(secondRequest.status, 200)
  const secondMessage = captured.messages[1]
  assert.ok(secondMessage)
  const expiredToken = extractLinkToken(secondMessage.text, '/restablecer')
  await database.execute(
    sql`update auth_verifications
           set expires_at = now() - interval '1 hour'
         where identifier = ${`reset-password:${expiredToken}`}`,
  )
  const expired = await postJson(baseUrl, '/auth/reset-password', {
    token: expiredToken,
    password: 'otra-clave-segura',
  })
  assert.equal(expired.status, 400)
  assert.deepStrictEqual(await expired.json(), {
    error: { message: 'Invalid or expired reset token' },
  })
})

test('sin SMTP configurado forgot-password responde 503 seguro y usuarios desactivados no inician sesión', async (t) => {
  const { baseUrl, database } = await setupApp(t, { env: testEnv() })

  for (const email of [TEST_AUTH_EMAIL, 'no-existe@example.test']) {
    const response = await postJson(baseUrl, '/auth/forgot-password', { email })
    assert.equal(response.status, 503)
    assert.deepStrictEqual(await response.json(), {
      error: { message: 'Email service is not configured' },
    })
  }

  const disabledEmail = 'desactivado@example.test'
  await seedTestUser(database, {
    id: 'disabled-user',
    email: disabledEmail,
    emailVerified: true,
    banned: true,
    banReason: 'Desactivado por administrador',
  })
  const disabledLogin = await login(baseUrl, disabledEmail, TEST_AUTH_PASSWORD)
  assert.equal(disabledLogin.status, 403)
  assert.deepStrictEqual(await disabledLogin.json(), {
    error: { message: 'User is disabled' },
  })
  assert.equal(disabledLogin.headers.get('set-cookie'), null)
  assert.equal(await countSessions(database, 'disabled-user'), 0)

  const activeLogin = await login(baseUrl)
  assert.equal(activeLogin.status, 200)
  const cookie = cookiePairFrom(activeLogin)
  await database.execute(
    sql`update auth_users set banned = true where id = ${TEST_AUTH_USER_ID}`,
  )
  const me = await fetch(`${baseUrl}/auth/me`, { headers: { Cookie: cookie } })
  assert.equal(me.status, 401)
  const trips = await fetch(`${baseUrl}/trips`, { headers: { Cookie: cookie } })
  assert.equal(trips.status, 401)
})

test('reset-password autoservicio y un login en vuelo se serializan y el login no deja sesión viva', async (t) => {
  const LOCK_A = 918274
  const LOCK_B = 564739
  const testDatabase = await createTestDatabase('test_auth_self_reset_login_race')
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
  const captured = createCapturedMailer()
  const app = createApp(appDatabase, { mailer: captured.mailer, env: testEnv() })
  const server = await startTestServer(app)
  const locker = createDatabaseClient(dbEnv, { max: 1, onnotice: () => {} })
  t.after(async () => {
    await server.close()
    await locker.end({ timeout: 5 })
    await appClient.end({ timeout: 5 })
    await testDatabase.drop()
  })

  const requestReset = await postJson(server.baseUrl, '/auth/forgot-password', {
    email: TEST_AUTH_EMAIL,
  })
  assert.equal(requestReset.status, 200)
  assert.deepStrictEqual(await requestReset.json(), { ok: true })
  assert.equal(captured.messages.length, 1)
  const message = captured.messages[0]
  assert.ok(message)
  const resetToken = extractLinkToken(message.text, '/restablecer')
  const newPassword = 'nueva-clave-race-123'

  let resetPromise: Promise<Response> | undefined
  let loginPromise: Promise<Response> | undefined
  let loginSettled = false
  try {
    await testDatabase.database.execute(sql`
      create or replace function block_self_reset_account_update() returns trigger
      language plpgsql as $$ begin perform pg_advisory_xact_lock(918274, 564739); return new; end $$
    `)
    await testDatabase.database.execute(sql`
      create trigger block_self_reset_account_update before update on auth_accounts
      for each row execute function block_self_reset_account_update()
    `)
    await locker.unsafe(`select pg_advisory_lock(${LOCK_A}, ${LOCK_B})`)

    resetPromise = postJson(server.baseUrl, '/auth/reset-password', {
      token: resetToken,
      password: newPassword,
    })
    const resetDeadline = Date.now() + 5000
    let resetBlocked = false
    while (!resetBlocked && Date.now() < resetDeadline) {
      const rows = (await testDatabase.database.execute(sql`
        select count(*)::int as count from pg_locks
        where locktype = 'advisory' and not granted
          and classid = ${LOCK_A} and objid = ${LOCK_B}
      `)) as unknown as Array<{ count?: unknown }>
      resetBlocked = Number(rows[0]?.count ?? 0) > 0
      if (!resetBlocked) await new Promise((resolve) => setTimeout(resolve, 10))
    }
    assert.equal(resetBlocked, true, 'el reset quedó bloqueado antes de actualizar la contraseña')

    loginPromise = login(server.baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD).finally(
      () => {
        loginSettled = true
      },
    )
    const loginDeadline = Date.now() + 5000
    let loginBlockedOnUserRow = false
    while (!loginSettled && !loginBlockedOnUserRow && Date.now() < loginDeadline) {
      const rows = (await testDatabase.database.execute(sql`
        select count(*)::int as count
        from pg_stat_activity
        where state = 'active'
          and wait_event_type = 'Lock'
          and query ilike '%auth_sessions%'
          and (query ilike '%insert into%' or query ilike '%for update%')
      `)) as unknown as Array<{ count?: unknown }>
      loginBlockedOnUserRow = Number(rows[0]?.count ?? 0) > 0
      if (!loginBlockedOnUserRow) await new Promise((resolve) => setTimeout(resolve, 10))
    }
    assert.equal(
      loginSettled || loginBlockedOnUserRow,
      true,
      'el login en vuelo alcanzó la serialización o terminó',
    )

    await locker.unsafe(`select pg_advisory_unlock(${LOCK_A}, ${LOCK_B})`)
    const reset = await resetPromise
    resetPromise = undefined
    assert.equal(reset.status, 200)
    assert.deepStrictEqual(await reset.json(), { ok: true })

    const racedLogin = await loginPromise
    loginPromise = undefined
    const racedSetCookie = racedLogin.headers.getSetCookie?.()[0]?.split(';')[0]
    const meWithRacedCookie = await fetch(`${server.baseUrl}/auth/me`, {
      headers: racedSetCookie === undefined ? {} : { Cookie: racedSetCookie },
    })
    assert.equal(meWithRacedCookie.status, 401)
    assert.equal(racedLogin.status, 401)
    assert.deepStrictEqual(await racedLogin.json(), {
      error: { message: 'Invalid credentials' },
    })
    assert.equal(racedLogin.headers.get('set-cookie'), null)
    assert.equal(await countSessions(testDatabase.database, TEST_AUTH_USER_ID), 0)

    const oldPasswordLogin = await login(server.baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
    assert.equal(oldPasswordLogin.status, 401)
    const newPasswordLogin = await login(server.baseUrl, TEST_AUTH_EMAIL, newPassword)
    assert.equal(newPasswordLogin.status, 200)

    const reusedToken = await postJson(server.baseUrl, '/auth/reset-password', {
      token: resetToken,
      password: 'otra-clave-segura-123',
    })
    assert.equal(reusedToken.status, 400)
    assert.deepStrictEqual(await reusedToken.json(), {
      error: { message: 'Invalid or expired reset token' },
    })
  } finally {
    await locker.unsafe(`select pg_advisory_unlock(${LOCK_A}, ${LOCK_B})`).catch(() => undefined)
    if (resetPromise !== undefined) await resetPromise.catch(() => undefined)
    if (loginPromise !== undefined) await loginPromise.catch(() => undefined)
    await testDatabase.database.execute(
      sql`drop trigger if exists block_self_reset_account_update on auth_accounts`,
    )
    await testDatabase.database.execute(
      sql`drop function if exists block_self_reset_account_update()`,
    )
  }
})

test('reset-password autoservicio conserva token y contraseña si falla la actualización o la revocación', async (t) => {
  const captured = createCapturedMailer()
  const { baseUrl, database } = await setupApp(t, { mailer: captured.mailer })
  const oldLogin = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
  assert.equal(oldLogin.status, 200)
  const oldCookie = cookiePairFrom(oldLogin)
  assert.equal(await countSessions(database), 1)

  const requestReset = await postJson(baseUrl, '/auth/forgot-password', {
    email: TEST_AUTH_EMAIL,
  })
  assert.equal(requestReset.status, 200)
  const message = captured.messages[0]
  assert.ok(message)
  const token = extractLinkToken(message.text, '/restablecer')
  const newPassword = 'nueva-clave-rollback-123'

  try {
    await database.execute(sql`
      create or replace function fail_self_reset_account_update() returns trigger
      language plpgsql as $$ begin raise exception 'password update failed'; end $$
    `)
    await database.execute(sql`
      create trigger fail_self_reset_account_update before update on auth_accounts
      for each row execute function fail_self_reset_account_update()
    `)
    const failedUpdate = await postJson(baseUrl, '/auth/reset-password', {
      token,
      password: newPassword,
    })
    assert.equal(failedUpdate.status, 500)
    assert.deepStrictEqual(await failedUpdate.json(), {
      error: { message: 'Internal Server Error' },
    })
    assert.equal(await countSessions(database), 1)
    const meAfterFailedUpdate = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: oldCookie },
    })
    assert.equal(meAfterFailedUpdate.status, 200)
    const oldPasswordStillValid = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
    assert.equal(oldPasswordStillValid.status, 200)
    assert.equal(await countSessions(database), 2)
  } finally {
    await database.execute(
      sql`drop trigger if exists fail_self_reset_account_update on auth_accounts`,
    )
    await database.execute(sql`drop function if exists fail_self_reset_account_update()`)
  }

  try {
    await database.execute(sql`
      create or replace function fail_self_reset_session_delete() returns trigger
      language plpgsql as $$ begin raise exception 'session revocation failed'; end $$
    `)
    await database.execute(sql`
      create trigger fail_self_reset_session_delete before delete on auth_sessions
      for each row execute function fail_self_reset_session_delete()
    `)
    const failedDelete = await postJson(baseUrl, '/auth/reset-password', {
      token,
      password: newPassword,
    })
    assert.equal(failedDelete.status, 500)
    assert.deepStrictEqual(await failedDelete.json(), {
      error: { message: 'Internal Server Error' },
    })
    assert.equal(await countSessions(database), 2)
  } finally {
    await database.execute(
      sql`drop trigger if exists fail_self_reset_session_delete on auth_sessions`,
    )
    await database.execute(sql`drop function if exists fail_self_reset_session_delete()`)
  }

  const reset = await postJson(baseUrl, '/auth/reset-password', {
    token,
    password: newPassword,
  })
  assert.equal(reset.status, 200)
  assert.deepStrictEqual(await reset.json(), { ok: true })
  assert.equal(await countSessions(database), 0)
  const revoked = await fetch(`${baseUrl}/auth/me`, { headers: { Cookie: oldCookie } })
  assert.equal(revoked.status, 401)
  const oldPassword = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
  assert.equal(oldPassword.status, 401)
  const newPasswordLogin = await login(baseUrl, TEST_AUTH_EMAIL, newPassword)
  assert.equal(newPasswordLogin.status, 200)
})

test('dos resets concurrentes con el mismo token producen un 200 y un 400', async (t) => {
  const captured = createCapturedMailer()
  const { baseUrl } = await setupApp(t, { mailer: captured.mailer })
  const requestReset = await postJson(baseUrl, '/auth/forgot-password', {
    email: TEST_AUTH_EMAIL,
  })
  assert.equal(requestReset.status, 200)
  const message = captured.messages[0]
  assert.ok(message)
  const token = extractLinkToken(message.text, '/restablecer')
  const passwordA = 'clave-concurrente-a-123'
  const passwordB = 'clave-concurrente-b-123'
  const [responseA, responseB] = await Promise.all([
    postJson(baseUrl, '/auth/reset-password', { token, password: passwordA }),
    postJson(baseUrl, '/auth/reset-password', { token, password: passwordB }),
  ])
  const outcomes = [
    { password: passwordA, response: responseA },
    { password: passwordB, response: responseB },
  ]
  const successes = outcomes.filter((outcome) => outcome.response.status === 200)
  const failures = outcomes.filter((outcome) => outcome.response.status !== 200)
  assert.equal(successes.length, 1)
  assert.equal(failures.length, 1)
  const winner = successes[0]
  const loser = failures[0]
  assert.ok(winner)
  assert.ok(loser)
  assert.deepStrictEqual(await winner.response.json(), { ok: true })
  assert.equal(loser.response.status, 400)
  assert.deepStrictEqual(await loser.response.json(), {
    error: { message: 'Invalid or expired reset token' },
  })
  const oldPassword = await login(baseUrl, TEST_AUTH_EMAIL, TEST_AUTH_PASSWORD)
  assert.equal(oldPassword.status, 401)
  const winningPassword = await login(baseUrl, TEST_AUTH_EMAIL, winner.password)
  assert.equal(winningPassword.status, 200)
  const losingPassword = await login(baseUrl, TEST_AUTH_EMAIL, loser.password)
  assert.equal(losingPassword.status, 401)
})

test('en producción la cookie de sesión es Secure', async (t) => {
  const { baseUrl } = await setupApp(t, {
    env: testEnv({
      NODE_ENV: 'production',
      AUTH_BASE_URL: 'https://rutas.example.test',
    }),
  })
  const response = await login(baseUrl)
  assert.equal(response.status, 200)
  const setCookie = firstSetCookie(response)
  assert.match(setCookie, /;\s*Secure/i)
  assert.match(setCookie, /HttpOnly/i)
  assert.match(setCookie, /SameSite=Lax/i)
})
