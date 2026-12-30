import { deepStrictEqual, ok, rejects, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { RequestError } from '../../src/shared/api/errors'
import {
  fetchCurrentUser,
  loginErrorMessageOf,
  loginWithCredentials,
  logoutErrorMessageOf,
  logoutSession,
  requestPasswordReset,
} from '../../src/features/auth/data/authApi'
import {
  OfflineLogoutBlockedError,
  isOfflineLogoutBlockedError,
  pendingOutboxCountForLogout,
} from '../../src/features/auth/data/offlineSession'
import {
  createInMemoryOfflineStore,
  createOfflineCore,
  getDefaultOfflineCore,
  resetDefaultOfflineCoreForTests,
  setDefaultOfflineCoreForTests,
} from '../../src/shared/offline'
import { listAdminUsersFromApi } from '../../src/features/users/data/adminUsersApi'
import { sampleTrip } from './fixtures'
import {
  authUser,
  createFakeEnvironment,
} from './offlineIntegrationHarness'

const realFetch = globalThis.fetch
const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')

function stubFetch(implementation: typeof fetch): void {
  globalThis.fetch = implementation
}

function stubOfflineNavigator(): void {
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: false },
    configurable: true,
  })
}

function restoreGlobals(): void {
  globalThis.fetch = realFetch
  resetDefaultOfflineCoreForTests()
  if (navigatorDescriptor === undefined) {
    Reflect.deleteProperty(globalThis, 'navigator')
  } else {
    Object.defineProperty(globalThis, 'navigator', navigatorDescriptor)
  }
}

function setupCore() {
  const store = createInMemoryOfflineStore()
  const environment = createFakeEnvironment(true)
  const core = createOfflineCore({
    store,
    connectionEnvironment: environment,
    registerHttpMonitor: true,
  })
  setDefaultOfflineCoreForTests(core)
  return { store, environment, core }
}

const userResponse = (user: Record<string, unknown>) =>
  new Response(JSON.stringify({ user }), { status: 200 })

test('fetchCurrentUser persiste solo metadatos AuthUser por cuenta al tener éxito online', async () => {
  try {
    setupCore()
    stubFetch((async () =>
      userResponse({
        ...authUser(),
        cookie: 'session=secreta',
        token: 'token-secreto',
      })) as typeof fetch)

    const first = await fetchCurrentUser()
    strictEqual(first?.id, 'user-a')
    const sessionA = await getDefaultOfflineCore().store.readSession('user-a')
    deepStrictEqual(Object.keys(sessionA?.user ?? {}).sort(), [
      'email',
      'emailVerified',
      'id',
      'name',
      'role',
    ])
    strictEqual('cookie' in (sessionA?.user ?? {}), false)
    strictEqual('token' in (sessionA?.user ?? {}), false)
    strictEqual(getDefaultOfflineCore().activeAccountId(), 'user-a')

    stubFetch((async () =>
      userResponse(authUser({ id: 'user-b', email: 'b@example.test' }))) as typeof fetch)
    await fetchCurrentUser()

    strictEqual(
      (await getDefaultOfflineCore().store.readSession('user-a'))?.user.id,
      'user-a',
    )
    strictEqual(
      (await getDefaultOfflineCore().store.readSession('user-b'))?.user.id,
      'user-b',
    )
    strictEqual(getDefaultOfflineCore().activeAccountId(), 'user-b')
  } finally {
    restoreGlobals()
  }
})

test('fetchCurrentUser abre con la sesión guardada ante offline, red, timeout o 5xx', async () => {
  try {
    const { core } = setupCore()
    await core.saveSession(authUser())

    stubFetch((async () => {
      throw new DOMException('venció', 'TimeoutError')
    }) as typeof fetch)
    strictEqual((await fetchCurrentUser())?.id, 'user-a')

    stubFetch((async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch)
    strictEqual((await fetchCurrentUser())?.id, 'user-a')

    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'caído' } }), {
        status: 503,
      })) as typeof fetch)
    strictEqual((await fetchCurrentUser())?.email, 'a@example.test')

    stubOfflineNavigator()
    stubFetch((async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch)
    strictEqual((await fetchCurrentUser())?.id, 'user-a')

    resetDefaultOfflineCoreForTests()
    const fresh = setupCore()
    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'caído' } }), {
        status: 500,
      })) as typeof fetch)
    await rejects(fetchCurrentUser(), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'http')
      strictEqual(error.status, 500)
      return true
    })

    stubFetch((async () => {
      throw new DOMException('venció', 'TimeoutError')
    }) as typeof fetch)
    await rejects(fetchCurrentUser(), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'timeout')
      return true
    })
    strictEqual(fresh.core.activeAccountId(), null)
  } finally {
    restoreGlobals()
  }
})

test('un 401 limpia solo la sesión cacheada y conserva snapshots y outbox', async () => {
  try {
    const { core } = setupCore()
    await core.saveSession(authUser())
    await core.saveSession(authUser({ id: 'user-b', email: 'b@example.test' }))
    core.setActiveAccountId('user-a')
    await core.store.writeSection('user-a', 'trips', [sampleTrip()])
    await core.store.writeSection('user-b', 'trips', [sampleTrip({ id: 'trip-b' })])
    await core.outbox.enqueue('user-a', {
      kind: 'trip.update',
      entityId: 'flete-1',
      payload: { trip: sampleTrip() },
    })

    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'Not authenticated' } }), {
        status: 401,
      })) as typeof fetch)
    strictEqual(await fetchCurrentUser(), null)

    strictEqual(await core.store.readSession('user-a'), null)
    deepStrictEqual(await core.store.readSection('user-a', 'trips'), [sampleTrip()])
    strictEqual(await core.outbox.countPending('user-a'), 1)
    strictEqual((await core.store.readSession('user-b'))?.accountId, 'user-b')
    deepStrictEqual(await core.store.readSection('user-b', 'trips'), [
      sampleTrip({ id: 'trip-b' }),
    ])
  } finally {
    restoreGlobals()
  }
})

test('login, recuperación y admin siguen siendo solo online', async () => {
  try {
    const { core } = setupCore()
    await core.saveSession(authUser())
    stubOfflineNavigator()
    stubFetch((async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch)

    await rejects(
      loginWithCredentials('a@example.test', 'clave-segura'),
      (error: unknown) => {
        ok(error instanceof RequestError)
        strictEqual(error.kind, 'offline')
        strictEqual(
          loginErrorMessageOf(error),
          'Sin conexión. Revisa tu internet e inténtalo de nuevo.',
        )
        return true
      },
    )
    await rejects(requestPasswordReset('a@example.test'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'offline')
      return true
    })
    await rejects(listAdminUsersFromApi(), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'offline')
      return true
    })
    strictEqual((await core.store.readSession('user-a'))?.accountId, 'user-a')
    strictEqual(await core.outbox.countPending('user-a'), 0)
  } finally {
    restoreGlobals()
  }
})

test('logout bloquea con outbox pendiente y al cerrar limpia solo la cuenta activa', async () => {
  try {
    const { core } = setupCore()
    await core.saveSession(authUser())
    await core.saveSession(authUser({ id: 'user-b', email: 'b@example.test' }))
    core.setActiveAccountId('user-a')
    await core.store.writeSection('user-a', 'trips', [sampleTrip()])
    await core.store.writeSection('user-b', 'trips', [sampleTrip({ id: 'trip-b' })])
    const op = await core.outbox.enqueue('user-a', {
      kind: 'trip.update',
      entityId: 'flete-1',
      payload: { trip: sampleTrip() },
    })
    strictEqual(await pendingOutboxCountForLogout(), 1)

    let fetchCalls = 0
    stubFetch((async () => {
      fetchCalls += 1
      return new Response(JSON.stringify({ ok: true }), { status: 200 })
    }) as typeof fetch)

    await rejects(logoutSession(), (error: unknown) => {
      ok(isOfflineLogoutBlockedError(error))
      strictEqual(error instanceof OfflineLogoutBlockedError, true)
      strictEqual(error.pendingCount, 1)
      strictEqual(error.accountId, 'user-a')
      ok(
        logoutErrorMessageOf(error).includes(
          'Sincronízalos o descártalos antes de cerrar sesión.',
        ),
      )
      return true
    })
    strictEqual(fetchCalls, 0)
    strictEqual((await core.store.readSession('user-a'))?.accountId, 'user-a')

    await core.outbox.remove('user-a', op.opId)
    stubFetch((async () => new Response('', { status: 500 })) as typeof fetch)
    await rejects(logoutSession(), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.status, 500)
      return true
    })
    strictEqual((await core.store.readSession('user-a'))?.accountId, 'user-a')

    stubFetch((async () => new Response(JSON.stringify({ ok: true }), { status: 200 })) as typeof fetch)
    await logoutSession()

    strictEqual(await core.store.readSession('user-a'), null)
    strictEqual(await core.store.readSection('user-a', 'trips'), null)
    strictEqual(await core.outbox.countPending('user-a'), 0)
    strictEqual((await core.store.readSession('user-b'))?.accountId, 'user-b')
    deepStrictEqual(await core.store.readSection('user-b', 'trips'), [
      sampleTrip({ id: 'trip-b' }),
    ])
    strictEqual(core.activeAccountId(), null)
  } finally {
    restoreGlobals()
  }
})
