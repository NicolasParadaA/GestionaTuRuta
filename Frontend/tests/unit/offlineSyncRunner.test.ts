import { deepStrictEqual, ok, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { RequestError } from '../../src/shared/api/errors'
import {
  createConnectionMonitor,
  createInMemoryOfflineStore,
  createOutboxStore,
  createSyncRunner,
  snapshotHashOf,
  type ConnectionEnvironment,
  type SyncTransport,
  type SyncTransportRequest,
  type SyncTransportResponse,
} from '../../src/shared/offline'

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

async function waitFor(predicate: () => boolean, label = 'espera'): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (predicate()) return
    await tick()
  }
  throw new Error(`Tiempo de espera agotado: ${label}`)
}

function fakeEnvironment(initialOnline = true) {
  let online = initialOnline
  const onlineListeners = new Set<() => void>()
  const offlineListeners = new Set<() => void>()
  const env: ConnectionEnvironment & {
    setOnline(value: boolean): void
    emitOnline(): void
    emitOffline(): void
  } = {
    isOnline: () => online,
    onOnline(listener) {
      onlineListeners.add(listener)
      return () => onlineListeners.delete(listener)
    },
    onOffline(listener) {
      offlineListeners.add(listener)
      return () => offlineListeners.delete(listener)
    },
    setOnline(value) {
      online = value
    },
    emitOnline() {
      online = true
      for (const listener of [...onlineListeners]) listener()
    },
    emitOffline() {
      online = false
      for (const listener of [...offlineListeners]) listener()
    },
  }
  return env
}

function triggerEnvironment() {
  const online = new Set<() => void>()
  const visibility = new Set<() => void>()
  const focus = new Set<() => void>()
  return {
    environment: {
      onOnline(listener: () => void) {
        online.add(listener)
        return () => online.delete(listener)
      },
      onVisibilityVisible(listener: () => void) {
        visibility.add(listener)
        return () => visibility.delete(listener)
      },
      onFocus(listener: () => void) {
        focus.add(listener)
        return () => focus.delete(listener)
      },
    },
    emitOnline() {
      for (const listener of [...online]) listener()
    },
    emitVisibilityVisible() {
      for (const listener of [...visibility]) listener()
    },
    emitFocus() {
      for (const listener of [...focus]) listener()
    },
  }
}

function response(status: number, body?: unknown): SyncTransportResponse {
  return body === undefined ? { status } : { status, body }
}

test('run procesa el outbox FIFO, elimina cada éxito y llama al actualizador de snapshot', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  const connection = createConnectionMonitor({ environment: fakeEnvironment(true) })
  try {
    const op1 = await outbox.enqueue('user-a', {
      kind: 'trip.create',
      entityId: 'trip-1',
      payload: { origin: 'Maipú' },
    })
    const op2 = await outbox.enqueue('user-a', {
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: { destination: 'Rancagua' },
    })
    const op3 = await outbox.enqueue('user-a', {
      kind: 'trip.finish',
      entityId: 'trip-1',
      payload: {},
    })

    const calls: SyncTransportRequest[] = []
    const applied: string[] = []
    const transport: SyncTransport = async (request) => {
      calls.push(request)
      return response(200, { ok: true, kind: request.operation.kind })
    }
    const runner = createSyncRunner({
      accountId: 'user-a',
      outbox,
      connection,
      transport,
      onOperationSuccess: (update) => {
        applied.push(update.operation.opId)
        strictEqual((update.result as { ok: boolean }).ok, true)
      },
    })

    const summary = await runner.run()
    strictEqual(summary.succeeded, 3)
    strictEqual(summary.empty, false)
    deepStrictEqual(
      calls.map((call) => call.operation.kind),
      ['trip.create', 'trip.update', 'trip.finish'],
    )
    deepStrictEqual(
      calls.map((call) => call.idempotencyKey),
      [op1.opId, op2.opId, op3.opId],
    )
    deepStrictEqual(applied, [op1.opId, op2.opId, op3.opId])
    strictEqual(await outbox.countPending('user-a'), 0)
    strictEqual(connection.getSnapshot().pendingCount, 0)
    strictEqual(connection.getSnapshot().syncing, false)
    strictEqual(connection.getSnapshot().status, 'online')

    const emptySummary = await runner.run()
    strictEqual(emptySummary.empty, true)
    strictEqual(calls.length, 3)
  } finally {
    connection.stop()
    store.close()
  }
})

test('run es single-flight y la cola vacía no llama al transporte', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  try {
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let transportCalls = 0
    const runner = createSyncRunner({
      accountId: 'user-a',
      outbox,
      transport: async () => {
        transportCalls += 1
        await gate
        return response(200)
      },
    })

    const empty = await runner.run()
    strictEqual(empty.empty, true)
    strictEqual(transportCalls, 0)

    await outbox.enqueue('user-a', {
      kind: 'trip.create',
      entityId: 'trip-1',
      payload: {},
    })
    const first = runner.run()
    const second = runner.run()
    strictEqual(first, second)
    await tick()
    strictEqual(transportCalls, 1)
    release()
    const summary = await first
    strictEqual(summary.succeeded, 1)
    strictEqual(transportCalls, 1)
  } finally {
    store.close()
  }
})

test('un fallo transitorio deja la operación en cola con reintentos y backoff', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  const env = fakeEnvironment(true)
  const connection = createConnectionMonitor({ environment: env })
  try {
    const op = await outbox.enqueue('user-a', {
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: { origin: 'Maipú' },
    })
    let attempt = 0
    const requests: SyncTransportRequest[] = []
    const runner = createSyncRunner({
      accountId: 'user-a',
      outbox,
      connection,
      now: () => Date.parse('2026-12-20T12:00:00.000Z'),
      backoffMs: () => 5_000,
      transport: async (request) => {
        requests.push(request)
        attempt += 1
        if (attempt === 1) return response(503)
        return response(200, { ok: true })
      },
    })

    const first = await runner.run()
    strictEqual(first.retries, 1)
    strictEqual(connection.getSnapshot().status, 'server_unavailable')
    strictEqual(connection.getSnapshot().lastSyncError !== null, true)
    const queued = await outbox.get('user-a', op.opId)
    strictEqual(queued?.retries, 1)
    strictEqual(queued?.status, 'pending')
    strictEqual(queued?.lastError?.includes('503'), true)
    strictEqual(queued?.nextAttemptAt, '2026-12-20T12:00:05.000Z')
    deepStrictEqual(queued?.payload, { origin: 'Maipú' })

    const blocked = await runner.run()
    strictEqual(blocked.retries, 0)
    strictEqual(requests.length, 1)
    strictEqual(await outbox.countPending('user-a'), 1)

    const manual = await runner.run({ manual: true })
    strictEqual(manual.succeeded, 1)
    strictEqual(requests.length, 2)
    strictEqual(requests[0]?.idempotencyKey, requests[1]?.idempotencyKey)
    deepStrictEqual(requests[0]?.operation.payload, requests[1]?.operation.payload)
    strictEqual(await outbox.countPending('user-a'), 0)
  } finally {
    connection.stop()
    store.close()
  }
})

test('un fallo de red arrojado no pierde la operación y un timeout marca servidor no disponible', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  const env = fakeEnvironment(true)
  const connection = createConnectionMonitor({ environment: env })
  try {
    connection.start()
    await outbox.enqueue('user-a', {
      kind: 'credit.paid',
      entityId: 'trip-1',
      payload: { loadId: 'l1', paid: true },
    })
    let attempt = 0
    const runner = createSyncRunner({
      accountId: 'user-a',
      outbox,
      connection,
      now: () => 0,
      backoffMs: () => 0,
      transport: async () => {
        attempt += 1
        if (attempt === 1) throw new RequestError('timeout', 'tarde')
        if (attempt === 2) throw new TypeError('Failed to fetch')
        return response(200)
      },
    })

    const first = await runner.run()
    strictEqual(first.retries, 1)
    strictEqual(connection.getSnapshot().status, 'server_unavailable')
    strictEqual(await outbox.countPending('user-a'), 1)

    const second = await runner.run({ manual: true })
    strictEqual(second.retries, 1)
    strictEqual(connection.getSnapshot().status, 'server_unavailable')
    strictEqual(await outbox.countPending('user-a'), 1)

    env.emitOffline()
    await outbox.update('user-a', (await outbox.list('user-a'))[0]?.opId ?? '', {
      retries: 0,
      nextAttemptAt: null,
    })
    const offlineRunner = await runner.run({ manual: true })
    strictEqual(offlineRunner.retries, 0)
    strictEqual(offlineRunner.skipReason, 'offline')
    strictEqual(connection.getSnapshot().status, 'offline')
    strictEqual(await outbox.countPending('user-a'), 1)

    env.emitOnline()
    const third = await runner.run({ manual: true })
    strictEqual(third.succeeded, 1)
    strictEqual(await outbox.countPending('user-a'), 0)
  } finally {
    connection.stop()
    store.close()
  }
})

test('un conflicto detectado por fetchCurrent mueve la operación, pausa la cola y permite reintentar', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  try {
    const base = { id: 'trip-1', origin: 'Maipú' }
    const op1 = await outbox.enqueue('user-a', {
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: { origin: 'Maipú' },
      baseVersion: 'v1',
      baseSnapshotHash: snapshotHashOf(base),
      baseState: base,
    })
    const op2 = await outbox.enqueue('user-a', {
      kind: 'trip.finish',
      entityId: 'trip-1',
      payload: {},
    })

    let server = { version: 'v2', snapshotHash: snapshotHashOf({ id: 'trip-1', origin: 'Rancagua' }), state: { id: 'trip-1', origin: 'Rancagua' } }
    let fetchCalls = 0
    const transportCalls: SyncTransportRequest[] = []
    const conflicts: string[] = []
    const runner = createSyncRunner({
      accountId: 'user-a',
      outbox,
      fetchCurrent: async () => {
        fetchCalls += 1
        return server
      },
      transport: async (request) => {
        transportCalls.push(request)
        return response(200)
      },
      onConflict: (conflict) => conflicts.push(conflict.conflictId),
    })

    const first = await runner.run()
    strictEqual(first.conflicts, 1)
    strictEqual(first.paused, true)
    strictEqual(transportCalls.length, 0)
    strictEqual(fetchCalls, 1)
    strictEqual(await outbox.countPending('user-a'), 1)
    const conflict = await outbox.getConflict('user-a', op1.opId)
    strictEqual(conflict?.reason, 'base-mismatch')
    strictEqual(conflict?.serverVersion, 'v2')
    deepStrictEqual(conflict?.serverState, { id: 'trip-1', origin: 'Rancagua' })
    deepStrictEqual(conflicts, [op1.opId])

    const paused = await runner.run()
    strictEqual(paused.paused, true)
    strictEqual(paused.skipReason, 'conflict')
    strictEqual(transportCalls.length, 0)
    strictEqual(await outbox.countPending('user-a'), 1)

    server = {
      version: 'v3',
      snapshotHash: snapshotHashOf({ id: 'trip-1', origin: 'Santiago' }),
      state: { id: 'trip-1', origin: 'Santiago' },
    }
    const resolved = await runner.resolveConflict(op1.opId, { action: 'retry' })
    strictEqual(resolved.succeeded, 2)
    deepStrictEqual(
      transportCalls.map((request) => request.operation.kind),
      ['trip.update', 'trip.finish'],
    )
    strictEqual(transportCalls[0]?.operation.baseVersion, 'v3')
    deepStrictEqual(transportCalls[0]?.operation.baseState, { id: 'trip-1', origin: 'Santiago' })
    strictEqual(await outbox.countPending('user-a'), 0)
    strictEqual(await outbox.listConflicts('user-a').then((list) => list.length), 0)
    ok(op2.opId !== op1.opId)
  } finally {
    store.close()
  }
})

test('un 409 del transporte mueve a conflictos y discard reparar el snapshot del servidor', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  try {
    const op = await outbox.enqueue('user-a', {
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: { origin: 'Maipú' },
    })
    const next = await outbox.enqueue('user-a', {
      kind: 'trip.restore',
      entityId: 'trip-2',
      payload: {},
    })
    const snapshots: Array<{ reason: string; state: unknown }> = []
    let transportCalls = 0
    const runner = createSyncRunner({
      accountId: 'user-a',
      outbox,
      fetchCurrent: async () => ({
        version: 'v2',
        snapshotHash: 'hash-v2',
        state: { id: 'trip-1', origin: 'Rancagua' },
      }),
      transport: async () => {
        transportCalls += 1
        if (transportCalls === 1) return response(409, { error: 'conflict' })
        return response(200)
      },
      onServerSnapshot: (update) => {
        snapshots.push({ reason: update.reason, state: update.serverState })
      },
    })

    const first = await runner.run()
    strictEqual(first.conflicts, 1)
    strictEqual(transportCalls, 1)
    const conflict = await outbox.getConflict('user-a', op.opId)
    strictEqual(conflict?.reason, 'http-409')
    strictEqual(conflict?.serverVersion, 'v2')

    await runner.resolveConflict(op.opId, { action: 'discard-local' })
    deepStrictEqual(snapshots, [
      { reason: 'conflict-discard', state: { id: 'trip-1', origin: 'Rancagua' } },
    ])
    strictEqual(transportCalls, 2)
    strictEqual(await outbox.countPending('user-a'), 0)
    strictEqual(await outbox.listConflicts('user-a').then((list) => list.length), 0)
    ok(next.opId !== op.opId)
  } finally {
    store.close()
  }
})

test('reload-server refresca el snapshot y puede descartar o conservar la operación', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  try {
    const op = await outbox.enqueue('user-a', {
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: { origin: 'Maipú' },
    })
    await outbox.moveToConflict('user-a', op.opId, {
      reason: 'base-mismatch',
      serverState: { origin: 'viejo' },
      serverVersion: 'v1',
    })

    const snapshots: unknown[] = []
    const requests: SyncTransportRequest[] = []
    const runner = createSyncRunner({
      accountId: 'user-a',
      outbox,
      fetchCurrent: async () => ({
        version: 'v5',
        snapshotHash: 'hash-v5',
        state: { id: 'trip-1', origin: 'Nuevo' },
      }),
      transport: async (request) => {
        requests.push(request)
        return response(200)
      },
      onServerSnapshot: (update) => {
        snapshots.push(update.serverState)
      },
    })

    const summary = await runner.resolveConflict(op.opId, {
      action: 'reload-server',
      keepLocal: true,
    })
    strictEqual(summary.succeeded, 1)
    deepStrictEqual(snapshots, [{ id: 'trip-1', origin: 'Nuevo' }])
    strictEqual(requests.length, 1)
    strictEqual(requests[0]?.operation.baseVersion, 'v5')
    deepStrictEqual(requests[0]?.operation.baseState, { id: 'trip-1', origin: 'Nuevo' })

    const op2 = await outbox.enqueue('user-a', {
      kind: 'trip.trash',
      entityId: 'trip-2',
      payload: {},
    })
    await outbox.moveToConflict('user-a', op2.opId, {
      reason: 'http-409',
      serverState: { id: 'trip-2' },
    })
    const dropped = await runner.resolveConflict(op2.opId, {
      action: 'reload-server',
    })
    strictEqual(dropped.empty, true)
    strictEqual(await outbox.listConflicts('user-a').then((list) => list.length), 0)
    strictEqual(await outbox.countPending('user-a'), 0)
    strictEqual(snapshots.length, 2)
  } finally {
    store.close()
  }
})

test('un 401 detiene la sincronización e invoca el manejador sin borrar el outbox', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  const connection = createConnectionMonitor({ environment: fakeEnvironment(true) })
  try {
    const first = await outbox.enqueue('user-a', {
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: {},
    })
    await outbox.enqueue('user-a', {
      kind: 'trip.finish',
      entityId: 'trip-1',
      payload: {},
    })
    let transportCalls = 0
    let authExpired = 0
    const runner = createSyncRunner({
      accountId: 'user-a',
      outbox,
      connection,
      transport: async () => {
        transportCalls += 1
        return response(401)
      },
      onAuthExpired: () => {
        authExpired += 1
      },
    })

    const summary = await runner.run()
    strictEqual(summary.unauthorized, true)
    strictEqual(summary.paused, true)
    strictEqual(authExpired, 1)
    strictEqual(transportCalls, 1)
    strictEqual(await outbox.countPending('user-a'), 2)
    strictEqual((await outbox.get('user-a', first.opId))?.opId, first.opId)
    strictEqual(connection.getSnapshot().status, 'online')
    strictEqual(connection.getSnapshot().syncing, false)

    await outbox.update('user-a', first.opId, { retries: 0 })
    let secondAttempt = false
    const recoveringRunner = createSyncRunner({
      accountId: 'user-a',
      outbox,
      transport: async (request) => {
        if (!secondAttempt) {
          secondAttempt = true
          return response(401)
        }
        return response(200, { ok: request.idempotencyKey.length > 0 })
      },
    })
    const stopped = await recoveringRunner.run()
    strictEqual(stopped.unauthorized, true)
    strictEqual(await outbox.countPending('user-a'), 2)
  } finally {
    connection.stop()
    store.close()
  }
})

test('una operación rechazada con 4xx queda en cola sin perderse', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  try {
    const op = await outbox.enqueue('user-a', {
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: {},
    })
    const runner = createSyncRunner({
      accountId: 'user-a',
      outbox,
      transport: async () => response(400, { error: 'bad request' }),
    })

    const summary = await runner.run()
    strictEqual(summary.paused, true)
    strictEqual(summary.skipReason, 'rejected')
    const stored = await outbox.get('user-a', op.opId)
    strictEqual(stored?.status, 'failed')
    strictEqual(await outbox.countPending('user-a'), 1)
  } finally {
    store.close()
  }
})

test('las cuentas están aisladas: el runner solo procesa su cuenta', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  try {
    await outbox.enqueue('user-a', {
      kind: 'trip.create',
      entityId: 'trip-a',
      payload: {},
    })
    await outbox.enqueue('user-b', {
      kind: 'trip.create',
      entityId: 'trip-b',
      payload: {},
    })
    const seen: string[] = []
    const runner = createSyncRunner({
      accountId: 'user-a',
      outbox,
      transport: async (request) => {
        seen.push(request.operation.accountId)
        return response(200)
      },
    })

    const summary = await runner.run()
    strictEqual(summary.succeeded, 1)
    deepStrictEqual(seen, ['user-a'])
    strictEqual(await outbox.countPending('user-a'), 0)
    strictEqual(await outbox.countPending('user-b'), 1)
  } finally {
    store.close()
  }
})

test('start y los eventos online, visibilidad, foco y reintento manual disparan la sincronización', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  const env = fakeEnvironment(true)
  const connection = createConnectionMonitor({ environment: env })
  const triggers = triggerEnvironment()
  try {
    let transportCalls = 0
    const runner = createSyncRunner({
      accountId: 'user-a',
      outbox,
      connection,
      environment: triggers.environment,
      executors: {
        'trip.create': async () => {
          transportCalls += 1
          return response(200)
        },
      },
    })

    await outbox.enqueue('user-a', {
      kind: 'trip.create',
      entityId: 'trip-1',
      payload: {},
    })
    const started = await runner.start()
    strictEqual(started.succeeded, 1)
    strictEqual(transportCalls, 1)
    strictEqual(connection.getSnapshot().pendingCount, 0)

    await outbox.enqueue('user-a', {
      kind: 'trip.create',
      entityId: 'trip-2',
      payload: {},
    })
    triggers.emitOnline()
    await waitFor(() => transportCalls === 2, 'evento online')

    await outbox.enqueue('user-a', {
      kind: 'trip.create',
      entityId: 'trip-3',
      payload: {},
    })
    triggers.emitVisibilityVisible()
    await waitFor(() => transportCalls === 3, 'evento visibilidad')

    await outbox.enqueue('user-a', {
      kind: 'trip.create',
      entityId: 'trip-4',
      payload: {},
    })
    triggers.emitFocus()
    await waitFor(() => transportCalls === 4, 'evento foco')

    await outbox.enqueue('user-a', {
      kind: 'trip.create',
      entityId: 'trip-5',
      payload: {},
    })
    connection.requestManualRetry()
    await waitFor(() => transportCalls === 5, 'reintento manual')

    runner.stop()
    await outbox.enqueue('user-a', {
      kind: 'trip.create',
      entityId: 'trip-6',
      payload: {},
    })
    triggers.emitFocus()
    triggers.emitOnline()
    connection.requestManualRetry()
    await tick()
    strictEqual(transportCalls, 5)
  } finally {
    connection.stop()
    store.close()
  }
})

test('error al obtener el estado actual deja la operación en cola con reintento', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  try {
    await outbox.enqueue('user-a', {
      kind: 'trip.update',
      entityId: 'trip-1',
      payload: {},
      baseVersion: 'v1',
    })
    let transportCalls = 0
    const runner = createSyncRunner({
      accountId: 'user-a',
      outbox,
      fetchCurrent: async () => {
        throw new RequestError('network', 'sin red')
      },
      transport: async () => {
        transportCalls += 1
        return response(200)
      },
    })
    const summary = await runner.run()
    strictEqual(summary.retries, 1)
    strictEqual(transportCalls, 0)
    strictEqual(await outbox.countPending('user-a'), 1)
  } finally {
    store.close()
  }
})

test('el runner llama al ejecutor por tipo de operación antes que al transporte', async () => {
  const store = createInMemoryOfflineStore()
  const outbox = createOutboxStore(store)
  try {
    await outbox.enqueue('user-a', {
      kind: 'credit.paid',
      entityId: 'trip-1',
      payload: {},
    })
    const used: string[] = []
    const runner = createSyncRunner({
      accountId: 'user-a',
      outbox,
      transport: async () => {
        used.push('transport')
        return response(200)
      },
      executors: {
        'credit.paid': async () => {
          used.push('credit.paid')
          return response(200)
        },
      },
    })
    const summary = await runner.run()
    strictEqual(summary.succeeded, 1)
    deepStrictEqual(used, ['credit.paid'])
  } finally {
    store.close()
  }
})
