import { deepStrictEqual, ok, rejects, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  createInMemoryOfflineStore,
  createOutboxStore,
  outboxOperationKinds,
} from '../../src/shared/offline'

test('el outbox conserva todos los tipos de operación de la app', () => {
  deepStrictEqual([...outboxOperationKinds], [
    'trip.create',
    'trip.update',
    'trip.finish',
    'trip.reopen',
    'trip-expenses.replace',
    'expense.replaceAll',
    'trip.trash',
    'trip.restore',
    'trip.purge',
    'credit.paid',
  ])
})

test('enqueue asigna opId único y secuencia FIFO por cuenta', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store, { now: () => Date.parse('2026-12-20T12:00:00.000Z') })
  try {
    const first = await outbox.enqueue('user-a', {
      kind: 'trip.create',
      entityId: 'trip-1',
      payload: { origin: 'Maipú', destination: 'Rancagua' },
    })
    const second = await outbox.enqueue('user-a', {
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: { origin: 'Maipú' },
      baseVersion: 'v1',
      baseSnapshotHash: 'hash-1',
      baseState: { id: 'trip-1', origin: 'Maipú' },
    })
    const third = await outbox.enqueue('user-a', {
      kind: 'expense.replaceAll',
      entityId: 'expenses',
      payload: [],
    })

    strictEqual(first.sequence, 1)
    strictEqual(second.sequence, 2)
    strictEqual(third.sequence, 3)
    ok(new Set([first.opId, second.opId, third.opId]).size === 3)
    strictEqual(first.accountId, 'user-a')
    strictEqual(first.retries, 0)
    strictEqual(first.status, 'pending')
    strictEqual(first.createdAt, '2026-12-20T12:00:00.000Z')
    strictEqual(second.baseVersion, 'v1')
    strictEqual(second.baseSnapshotHash, 'hash-1')
    deepStrictEqual(second.baseState, { id: 'trip-1', origin: 'Maipú' })

    deepStrictEqual(
      (await outbox.list('user-a')).map((operation) => operation.opId),
      [first.opId, second.opId, third.opId],
    )

    await rejects(
      outbox.enqueue('user-a', {
        opId: first.opId,
        kind: 'trip.update',
        entityId: 'trip-1',
        payload: {},
      }),
      /duplicada|existe/i,
    )
  } finally {
    store.close()
  }
})

test('el outbox lista, actualiza, cuenta y elimina de forma idempotente', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  try {
    const a = await outbox.enqueue('user-a', {
      kind: 'trip.create',
      entityId: 'trip-1',
      payload: {},
    })
    const b = await outbox.enqueue('user-a', {
      kind: 'credit.paid',
      entityId: 'trip-1',
      payload: { loadId: 'load-1', paid: true },
    })
    await outbox.enqueue('user-a', {
      kind: 'trip.trash',
      entityId: 'trip-2',
      payload: {},
    })

    strictEqual(await outbox.countPending('user-a'), 3)
    strictEqual(await outbox.countPendingByEntity('user-a', 'trip-1'), 2)
    strictEqual((await outbox.listByEntity('user-a', 'trip-1')).length, 2)
    deepStrictEqual(await outbox.pendingEntityIds('user-a'), ['trip-1', 'trip-2'])

    const updated = await outbox.update('user-a', a.opId, {
      retries: 2,
      lastError: 'red caída',
      nextAttemptAt: '2026-12-20T12:01:00.000Z',
    })
    strictEqual(updated?.retries, 2)
    strictEqual(updated?.lastError, 'red caída')
    strictEqual(updated?.sequence, 1)

    const removed = await outbox.remove('user-a', b.opId)
    strictEqual(removed?.opId, b.opId)
    strictEqual(await outbox.remove('user-a', b.opId), null)
    strictEqual(await outbox.countPending('user-a'), 2)
  } finally {
    store.close()
  }
})

test('outbox y conflictos se aíslan por cuenta y persisten al recargar', async () => {
  const store = createInMemoryOfflineStore()
  try {
    const firstLoad = createOutboxStore(store)
    const opA = await firstLoad.enqueue('user-a', {
      kind: 'trip.purge',
      entityId: 'trip-a',
      payload: { confirmed: true },
    })
    const opB = await firstLoad.enqueue('user-b', {
      kind: 'trip.finish',
      entityId: 'trip-b',
      payload: {},
    })

    const reloaded = createOutboxStore(store)
    deepStrictEqual(
      (await reloaded.list('user-a')).map((operation) => operation.opId),
      [opA.opId],
    )
    deepStrictEqual(
      (await reloaded.list('user-b')).map((operation) => operation.opId),
      [opB.opId],
    )

    const nextA = await reloaded.enqueue('user-a', {
      kind: 'trip.restore',
      entityId: 'trip-a',
      payload: {},
    })
    strictEqual(nextA.sequence, 2)

    await reloaded.clearAccount('user-b')
    strictEqual(await reloaded.countPending('user-b'), 0)
    strictEqual(await reloaded.countPending('user-a'), 2)
  } finally {
    store.close()
  }
})

test('moveToConflict saca la operación del outbox y guarda el conflicto por separado', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  try {
    const op = await outbox.enqueue('user-a', {
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: { origin: 'Maipú' },
      baseVersion: 'v1',
      baseSnapshotHash: 'hash-v1',
      baseState: { origin: 'Maipú' },
    })
    const next = await outbox.enqueue('user-a', {
      kind: 'trip.trash',
      entityId: 'trip-1',
      payload: {},
    })

    const conflict = await outbox.moveToConflict('user-a', op.opId, {
      reason: 'http-409',
      serverState: { origin: 'Rancagua' },
      serverVersion: 'v2',
      serverSnapshotHash: 'hash-v2',
      message: 'Cambió en el servidor',
      detectedAt: '2026-12-20T12:05:00.000Z',
    })

    strictEqual(conflict.conflictId, op.opId)
    strictEqual(conflict.reason, 'http-409')
    deepStrictEqual(conflict.serverState, { origin: 'Rancagua' })
    strictEqual(conflict.serverVersion, 'v2')
    strictEqual(conflict.operation.opId, op.opId)
    deepStrictEqual(
      (await outbox.list('user-a')).map((operation) => operation.opId),
      [next.opId],
    )
    deepStrictEqual(
      (await outbox.listConflicts('user-a')).map((entry) => entry.conflictId),
      [op.opId],
    )
    strictEqual((await outbox.getConflict('user-a', op.opId))?.reason, 'http-409')
    strictEqual(await outbox.countPending('user-a'), 1)
  } finally {
    store.close()
  }
})

test('requeueConflict reintenta con base refrescada y conserva el orden original', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  try {
    const first = await outbox.enqueue('user-a', {
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: { origin: 'Maipú' },
      baseVersion: 'v1',
      baseSnapshotHash: 'hash-v1',
      baseState: { origin: 'Maipú' },
    })
    const second = await outbox.enqueue('user-a', {
      kind: 'trip.finish',
      entityId: 'trip-1',
      payload: {},
    })
    await outbox.moveToConflict('user-a', first.opId, {
      reason: 'base-mismatch',
      serverState: { origin: 'Santiago' },
      serverVersion: 'v2',
      serverSnapshotHash: 'hash-v2',
    })

    const requeued = await outbox.requeueConflict('user-a', first.opId, {
      baseVersion: 'v3',
      baseSnapshotHash: 'hash-v3',
      baseState: { origin: 'Santiago' },
    })

    ok(requeued !== null)
    strictEqual(requeued.sequence, 1)
    strictEqual(requeued.baseVersion, 'v3')
    strictEqual(requeued.baseSnapshotHash, 'hash-v3')
    deepStrictEqual(requeued.baseState, { origin: 'Santiago' })
    strictEqual(requeued.retries, 0)
    strictEqual(requeued.status, 'pending')
    strictEqual(requeued.nextAttemptAt, null)
    deepStrictEqual(
      (await outbox.list('user-a')).map((operation) => operation.opId),
      [first.opId, second.opId],
    )
    deepStrictEqual(await outbox.listConflicts('user-a'), [])
  } finally {
    store.close()
  }
})

test('discardConflict elimina el conflicto y no reinserta la operación', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  try {
    const op = await outbox.enqueue('user-a', {
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: {},
    })
    await outbox.moveToConflict('user-a', op.opId, {
      reason: 'base-mismatch',
      serverState: { id: 'trip-1' },
      serverVersion: 'v2',
    })
    const dropped = await outbox.discardConflict('user-a', op.opId)
    strictEqual(dropped?.conflictId, op.opId)
    strictEqual(await outbox.discardConflict('user-a', op.opId), null)
    strictEqual(await outbox.countPending('user-a'), 0)
    deepStrictEqual(await outbox.listConflicts('user-a'), [])
  } finally {
    store.close()
  }
})
