import assert from 'node:assert/strict'
import test from 'node:test'
import { sql } from 'drizzle-orm'
import { verifyPassword } from 'better-auth/crypto'
import { createApp } from '../../src/app.js'
import { AdminBootstrapError, createAdminUser } from '../../src/features/auth/admin.js'
import { parseAuthEnv } from '../../src/features/auth/config.js'
import { createAuth } from '../../src/features/auth/server.js'
import { readCreateAdminInput } from '../../src/scripts/createAdmin.js'
import {
  TEST_AUTH_BASE_URL,
  TEST_AUTH_SESSION_SECRET,
  createCapturedMailer,
} from '../support/auth.js'
import { createTestDatabase } from '../support/testDatabase.js'
import { startTestServer } from '../support/testServer.js'

function testEnv(): NodeJS.ProcessEnv {
  return {
    AUTH_SESSION_SECRET: TEST_AUTH_SESSION_SECRET,
    AUTH_BASE_URL: TEST_AUTH_BASE_URL,
    NODE_ENV: 'test',
  }
}

test('createAdminUser crea un administrador verificado que puede iniciar sesión con rol admin', async (t) => {
  const testDatabase = await createTestDatabase('test_admin_bootstrap')
  const captured = createCapturedMailer()
  const env = testEnv()
  const authEnv = parseAuthEnv(env)
  const auth = createAuth(testDatabase.database, authEnv, {
    mailer: captured.mailer,
    nodeEnv: 'test',
  })

  const email = 'admin@example.test'
  const password = 'clave-admin-123'
  const admin = await createAdminUser(auth, {
    name: 'Administrador',
    email,
    password,
  })
  assert.equal(admin.email, email)
  assert.equal(admin.name, 'Administrador')
  assert.equal(admin.role, 'admin')
  assert.equal(admin.emailVerified, true)

  const server = await startTestServer(
    createApp(testDatabase.database, { mailer: captured.mailer, env }),
  )
  t.after(async () => {
    await server.close()
    await testDatabase.drop()
  })

  const response = await fetch(`${server.baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  assert.equal(response.status, 200)
  assert.deepStrictEqual(await response.json(), {
    user: {
      id: admin.id,
      name: 'Administrador',
      email,
      role: 'admin',
      emailVerified: true,
    },
  })

  const rows = (await testDatabase.database.execute(
    sql`select role, email_verified from auth_users where email = ${email}`,
  )) as unknown as Array<{ role: string; email_verified: boolean }>
  assert.deepStrictEqual(rows[0], { role: 'admin', email_verified: true })

  const accountRows = (await testDatabase.database.execute(
    sql`select password from auth_accounts where user_id = ${admin.id}`,
  )) as unknown as Array<{ password: string }>
  const storedHash = accountRows[0]?.password
  assert.ok(storedHash)
  assert.equal(storedHash.includes(password), false)
  assert.equal(await verifyPassword({ hash: storedHash, password }), true)

  await assert.rejects(
    () =>
      createAdminUser(auth, {
        name: 'Duplicado',
        email,
        password,
      }),
    (error: unknown) => {
      assert.ok(error instanceof AdminBootstrapError)
      assert.match(error.message, /already exists/i)
      assert.equal(error.message.includes(password), false)
      return true
    },
  )

  await assert.rejects(
    () =>
      createAdminUser(auth, {
        name: 'Corta',
        email: 'corta@example.test',
        password: '1234567',
      }),
    (error: unknown) => {
      assert.ok(error instanceof AdminBootstrapError)
      assert.match(error.message, /password/)
      assert.equal(error.message.includes('1234567'), false)
      return true
    },
  )
})

test('readCreateAdminInput accepta flags y variables de entorno sin registrar la contraseña', async () => {
  const fromFlags = await readCreateAdminInput(
    ['--name', 'Ana', '--email=ana@example.test'],
    { ADMIN_PASSWORD: 'clave-segura-123' },
  )
  assert.deepStrictEqual(fromFlags, {
    name: 'Ana',
    email: 'ana@example.test',
    password: 'clave-segura-123',
  })

  const fromEnv = await readCreateAdminInput([], {
    ADMIN_NAME: 'Beto',
    ADMIN_EMAIL: 'beto@example.test',
    ADMIN_PASSWORD: 'otra-clave-123',
  })
  assert.deepStrictEqual(fromEnv, {
    name: 'Beto',
    email: 'beto@example.test',
    password: 'otra-clave-123',
  })

  await assert.rejects(
    () => readCreateAdminInput([], { ADMIN_PASSWORD: 'secreta-no-debe-salir' }),
    (error: unknown) => {
      assert.ok(error instanceof Error)
      assert.match(error.message, /name, email/)
      assert.equal(error.message.includes('secreta-no-debe-salir'), false)
      return true
    },
  )
})
