import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  createApiHealthProbe,
  createInMemoryOfflineStore,
  createOfflineEngine,
  createOfflineSession,
  type SyncTransportResponse,
} from '../../src/shared/offline'

test('createOfflineEngine guarda sesión, secciones y sincroniza el outbox',
  async () => {
    const store = createInMemoryOfflineStore()
    const connectionEnvironment = {
      isOnline: () => true,
      onOnline: () => () => {},
      onOffline: () => () => {},
    }
    const engine = createOfflineEngine({
      store,
      accountId: 'user-a',
      connectionEnvironment,
      transport: async (): Promise<SyncTransportResponse> => ({ status: 200 }),
    })
    try {
      const session = await engine.saveSession({
        id: 'user-a',
        name: 'Conductora A',
        email: 'a@example.test',
        role: 'driver',
        emailVerified: true,
      })
      strictEqual(session.accountId, 'user-a')
      strictEqual((await engine.readSession())?.user.email, 'a@example.test')
      strictEqual((await engine.readLatestSession())?.accountId, 'user-a')

      await engine.writeSection('trips', [{ id: 'trip-1' }])
      deepStrictEqual(await engine.readSection('trips'), [{ id: 'trip-1' }])
      deepStrictEqual(await engine.listSections(), [{ key: 'trips', value: [{ id: 'trip-1' }] }])

      const op = await engine.enqueue({
        kind: 'trip.create',
        entityId: 'trip-1',
        payload: { origin: 'Maipú' },
      })
      strictEqual(op.accountId, 'user-a')
      strictEqual(engine.connection.getSnapshot().pendingCount, 1)

      const summary = await engine.start()
      strictEqual(summary.succeeded, 1)
      strictEqual(await engine.outbox.countPending('user-a'), 0)
      strictEqual(engine.connection.getSnapshot().pendingCount, 0)

      await engine.clearAccount()
      strictEqual(await engine.store.readSession('user-a'), null)
      strictEqual(await engine.store.listRecords('user-a', 'outbox').then((l) => l.length), 0)
    } finally {
      engine.stop()
      engine.connection.stop()
      store.close()
    }
  })

test('createOfflineEngine expone helpers de sesión y sonda de salud reutilizables', async () => {
  const store = createInMemoryOfflineStore()
  const engine = createOfflineEngine({
    store,
    accountId: () => null,
    connectionEnvironment: {
      isOnline: () => true,
      onOnline: () => () => {},
      onOffline: () => () => {},
    },
  })
  try {
    strictEqual(engine.activeAccountId(), null)
    strictEqual(await engine.readSession(), null)
    await engine.store.writeSession(createOfflineSession({
      id: 'user-z',
      name: 'Z',
      email: 'z@example.test',
      role: 'driver',
      emailVerified: false,
    }))
    strictEqual((await engine.readLatestSession())?.accountId, 'user-z')
    strictEqual(typeof createApiHealthProbe({ fetchImpl: async () => new Response('{}') }), 'function')
  } finally {
    engine.stop()
    engine.connection.stop()
    store.close()
  }
})
