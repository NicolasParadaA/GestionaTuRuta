import assert from 'node:assert/strict'
import test from 'node:test'
import { createApp } from '../../src/app.js'
import {
  TEST_AUTH_EMAIL,
  TEST_AUTH_USER_ID,
  TEST_AUTH_USER_NAME,
  installTestAuthEnv,
  installTestSession,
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

test('installTestSession instala la sesión solo en su prueba y restaura fetch al terminar', async (t) => {
  installTestAuthEnv()
  const fetchBefore = globalThis.fetch
  const testDatabase = await createTestDatabase('test_auth_support')
  t.after(async () => {
    await testDatabase.drop()
  })

  await t.test('subprueba con sesión', async (subtest) => {
    const server = await startTestServer(createApp(testDatabase.database))
    subtest.after(() => server.close())
    await installTestSession(subtest, server.baseUrl)

    assert.notEqual(globalThis.fetch, fetchBefore)

    const authenticated = await fetch(`${server.baseUrl}/auth/me`)
    assert.equal(authenticated.status, 200)
    assert.deepStrictEqual(await authenticated.json(), {
      user: EXPECTED_USER,
    })

    const explicitInvalidCookie = await fetch(`${server.baseUrl}/auth/me`, {
      headers: { Cookie: 'better-auth.session_token=invalida' },
    })
    assert.equal(explicitInvalidCookie.status, 401)
  })

  assert.equal(globalThis.fetch, fetchBefore)
})
