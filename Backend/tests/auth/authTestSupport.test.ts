import assert from 'node:assert/strict'
import test from 'node:test'
import { createApp } from '../../src/app.js'
import { installTestAuthEnv, installTestSession } from '../support/auth.js'
import { startTestServer } from '../support/testServer.js'

function createAuthOnlyDatabase(): Parameters<typeof createApp>[0] {
  return {
    execute: async () => [],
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

test('installTestSession instala la sesión solo en su prueba y restaura fetch al terminar', async (t) => {
  const fetchBefore = globalThis.fetch

  await t.test('subprueba con sesión', async (subtest) => {
    installTestAuthEnv()
    const server = await startTestServer(createApp(createAuthOnlyDatabase()))
    subtest.after(() => server.close())
    await installTestSession(subtest, server.baseUrl)

    assert.notEqual(globalThis.fetch, fetchBefore)

    const authenticated = await fetch(`${server.baseUrl}/auth/me`)
    assert.equal(authenticated.status, 200)
    assert.deepStrictEqual(await authenticated.json(), {
      user: { username: 'conductor' },
    })

    const explicitInvalidCookie = await fetch(`${server.baseUrl}/auth/me`, {
      headers: { Cookie: 'gestion_rutas_session=invalida' },
    })
    assert.equal(explicitInvalidCookie.status, 401)
  })

  assert.equal(globalThis.fetch, fetchBefore)
})
