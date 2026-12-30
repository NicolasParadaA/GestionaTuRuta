import { deepStrictEqual, ok, rejects, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  OFFLINE_DB_NAME,
  OFFLINE_DB_VERSION,
  createIndexedDbOfflineStore,
  createInMemoryOfflineStore,
  createOfflineSession,
  type OfflineLocalStore,
} from '../../src/shared/offline/persistence'
import type { OfflineUser } from '../../src/shared/offline/types'

const user = (overrides: Partial<OfflineUser> = {}): OfflineUser => ({
  id: 'user-a',
  name: 'Conductora A',
  email: 'a@example.test',
  role: 'driver',
  emailVerified: true,
  ...overrides,
})

test('la sesión local guarda solo metadatos AuthUser y se aísla por cuenta', async () => {
  const store = createInMemoryOfflineStore()
  try {
    const sessionA = createOfflineSession(user(), '2026-12-20T10:00:00.000Z')
    const sessionB = createOfflineSession(
      user({ id: 'user-b', name: 'Conductor B', email: 'b@example.test' }),
      '2026-12-20T11:00:00.000Z',
    )

    await store.writeSession({
      ...sessionA,
      user: { ...sessionA.user, cookie: 'session=secreto' } as unknown as OfflineUser,
      secret: 'no debe persistir',
    } as unknown as typeof sessionA)
    await store.writeSession(sessionB)

    const readA = await store.readSession('user-a')
    strictEqual(readA?.accountId, 'user-a')
    strictEqual(readA?.user.id, 'user-a')
    strictEqual(readA?.user.email, 'a@example.test')
    deepStrictEqual(Object.keys(readA?.user ?? {}).sort(), [
      'email',
      'emailVerified',
      'id',
      'name',
      'role',
    ])
    strictEqual('cookie' in (readA?.user ?? {}), false)
    strictEqual('secret' in (readA ?? {}), false)

    const latest = await store.readLatestSession()
    strictEqual(latest?.accountId, 'user-b')

    await store.deleteSession('user-b')
    strictEqual(await store.readSession('user-b'), null)
    strictEqual((await store.readLatestSession())?.accountId, 'user-a')
  } finally {
    store.close()
  }
})

test('writeSession rechaza una sesión con cuenta distinta al usuario', async () => {
  const store = createInMemoryOfflineStore()
  try {
    await rejects(
      store.writeSession({
        accountId: 'otra-cuenta',
        user: user(),
        savedAt: '2026-12-20T10:00:00.000Z',
      }),
      /cuenta/i,
    )
    strictEqual(await store.readSession('otra-cuenta'), null)
  } finally {
    store.close()
  }
})

test('las secciones tienen claves flexibles y se aíslan por cuenta', async () => {
  const store = createInMemoryOfflineStore()
  try {
    await store.writeSection('user-a', 'trips', [{ id: 't1' }])
    await store.writeSection('user-a', 'expenses', { total: 1200 })
    await store.writeSection('user-b', 'trips', [{ id: 't2' }])

    deepStrictEqual(await store.readSection('user-a', 'trips'), [{ id: 't1' }])
    deepStrictEqual(await store.readSection('user-a', 'expenses'), { total: 1200 })
    deepStrictEqual(await store.readSection('user-b', 'trips'), [{ id: 't2' }])
    strictEqual(await store.readSection('user-a', 'trash'), null)

    deepStrictEqual(
      (await store.listSections('user-a')).map((entry) => entry.key).sort(),
      ['expenses', 'trips'],
    )

    await store.deleteSection('user-a', 'expenses')
    strictEqual(await store.readSection('user-a', 'expenses'), null)
    deepStrictEqual(await store.readSection('user-b', 'trips'), [{ id: 't2' }])
  } finally {
    store.close()
  }
})

test('clearAccount borra solo los datos de la cuenta solicitada', async () => {
  const store = createInMemoryOfflineStore()
  try {
    await store.writeSession(createOfflineSession(user()))
    await store.writeSession(
      createOfflineSession(user({ id: 'user-b', email: 'b@example.test' })),
    )
    await store.writeSection('user-a', 'trips', ['a'])
    await store.writeSection('user-b', 'trips', ['b'])
    await store.putRecord('user-a', 'outbox', 'op-a', { opId: 'op-a' })
    await store.putRecord('user-a', 'conflicts', 'c-a', { conflictId: 'c-a' })
    await store.putRecord('user-b', 'outbox', 'op-b', { opId: 'op-b' })

    await store.clearAccount('user-a')

    strictEqual(await store.readSession('user-a'), null)
    strictEqual(await store.readSection('user-a', 'trips'), null)
    deepStrictEqual(await store.listRecords('user-a', 'outbox'), [])
    deepStrictEqual(await store.listRecords('user-a', 'conflicts'), [])
    deepStrictEqual(await store.listSections('user-a'), [])

    strictEqual((await store.readSession('user-b'))?.accountId, 'user-b')
    deepStrictEqual(await store.readSection('user-b', 'trips'), ['b'])
    strictEqual((await store.listRecords('user-b', 'outbox')).length, 1)
  } finally {
    store.close()
  }
})

test('las transacciones aplican lecturas y escrituras atómicas por cuenta', async () => {
  const store = createInMemoryOfflineStore()
  try {
    await store.putRecord('user-a', 'sections', 'counter', 1)
    await store.putRecord('user-b', 'sections', 'counter', 10)

    const result = await store.transact<number>('user-a', (records) => {
      const current = records.sections.find((record) => record.key === 'counter')?.value
      const next = (typeof current === 'number' ? current : 0) + 1
      return {
        result: next,
        writes: [
          { action: 'put' as const, collection: 'sections' as const, key: 'counter', value: next },
          {
            action: 'put' as const,
            collection: 'outbox' as const,
            key: 'op-1',
            value: { opId: 'op-1' },
          },
        ],
      }
    })

    strictEqual(result, 2)
    strictEqual(await store.readSection('user-a', 'counter'), 2)
    strictEqual(await store.readSection('user-b', 'counter'), 10)
    deepStrictEqual(await store.listRecords('user-a', 'outbox'), [
      { key: 'op-1', value: { opId: 'op-1' } },
    ])
    deepStrictEqual(await store.listRecords('user-b', 'outbox'), [])

    await rejects(
      store.transact('user-a', () => {
        throw new Error('fallo de transacción')
      }),
      /fallo de transacción/,
    )
    strictEqual(await store.readSection('user-a', 'counter'), 2)
  } finally {
    store.close()
  }
})

test('las lecturas devuelven copias y el adaptador de memoria conserva datos entre instancias', async () => {
  const store: OfflineLocalStore = createInMemoryOfflineStore()
  try {
    const original = { nested: { value: 1 } }
    await store.writeSection('user-a', 'trips', original)
    original.nested.value = 99
    deepStrictEqual(await store.readSection('user-a', 'trips'), { nested: { value: 1 } })

    const read = await store.readSection<{ nested: { value: number } }>('user-a', 'trips')
    ok(read !== null)
    read.nested.value = 50
    deepStrictEqual(await store.readSection('user-a', 'trips'), { nested: { value: 1 } })
  } finally {
    store.close()
  }
})

test('el adaptador IndexedDB expone versión de base y falla de forma explícita sin indexedDB', async () => {
  strictEqual(OFFLINE_DB_NAME, 'gestion-rutas-offline')
  strictEqual(OFFLINE_DB_VERSION, 1)

  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')
  try {
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true })
    const store = createIndexedDbOfflineStore()
    strictEqual(store.kind, 'indexeddb')
    await rejects(store.readSection('user-a', 'trips'), /IndexedDB/i)
    store.close()
  } finally {
    if (descriptor === undefined) Reflect.deleteProperty(globalThis, 'indexedDB')
    else Object.defineProperty(globalThis, 'indexedDB', descriptor)
  }
})
