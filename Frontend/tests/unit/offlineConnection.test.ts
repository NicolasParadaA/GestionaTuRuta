import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { RequestError } from '../../src/shared/api/errors'
import {
  ConnectionMonitor,
  createApiHealthProbe,
  createConnectionMonitor,
  type ConnectionEnvironment,
} from '../../src/shared/offline'

type FakeEnvironment = ConnectionEnvironment & {
  setOnline(value: boolean): void
  emitOnline(): void
  emitOffline(): void
}

function createFakeEnvironment(initialOnline = true): FakeEnvironment {
  let online = initialOnline
  const onlineListeners = new Set<() => void>()
  const offlineListeners = new Set<() => void>()
  return {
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
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

test('ConnectionMonitor distingue cliente sin conexión, servidor caído y en línea', () => {
  const env = createFakeEnvironment(true)
  const monitor = createConnectionMonitor({ environment: env })
  try {
    monitor.start()
    strictEqual(monitor.getSnapshot().status, 'online')

    monitor.reportResponse({ status: 503 })
    strictEqual(monitor.getSnapshot().status, 'server_unavailable')
    strictEqual(monitor.getSnapshot().browserOnline, true)

    monitor.reportResponse({ status: 200 })
    strictEqual(monitor.getSnapshot().status, 'online')

    monitor.reportFailure(new RequestError('timeout', 'tarde'))
    strictEqual(monitor.getSnapshot().status, 'server_unavailable')
    strictEqual(monitor.getSnapshot().browserOnline, true)

    monitor.reportFailure(new TypeError('Failed to fetch'))
    strictEqual(monitor.getSnapshot().status, 'server_unavailable')

    monitor.reportResponse({ status: 200 })
    env.emitOffline()
    strictEqual(monitor.getSnapshot().status, 'offline')
    strictEqual(monitor.getSnapshot().browserOnline, false)

    monitor.reportFailure(new TypeError('Failed to fetch'))
    strictEqual(monitor.getSnapshot().status, 'offline')

    env.emitOnline()
    strictEqual(monitor.getSnapshot().status, 'online')
    strictEqual(monitor.getSnapshot().browserOnline, true)
  } finally {
    monitor.stop()
  }
})

test('ConnectionMonitor mantiene estado estable y notifica cambios a suscriptores', () => {
  const env = createFakeEnvironment(true)
  const monitor = createConnectionMonitor({ environment: env })
  try {
    const initial = monitor.getSnapshot()
    strictEqual(monitor.getSnapshot(), initial)

    let notifications = 0
    const unsubscribe = monitor.subscribe(() => {
      notifications += 1
    })

    monitor.setSyncing(true)
    strictEqual(monitor.getSnapshot().syncing, true)
    strictEqual(notifications, 1)
    const afterSync = monitor.getSnapshot()

    monitor.setSyncing(true)
    strictEqual(monitor.getSnapshot(), afterSync)
    strictEqual(notifications, 1)

    monitor.setPendingCount(3)
    monitor.setLastSyncError('API caída')
    deepStrictEqual(monitor.getSnapshot(), {
      status: 'online',
      browserOnline: true,
      syncing: true,
      pendingCount: 3,
      lastSyncError: 'API caída',
    })

    monitor.setPendingCount(-2)
    strictEqual(monitor.getSnapshot().pendingCount, 0)

    unsubscribe()
    monitor.setLastSyncError(null)
    strictEqual(notifications, 4)
  } finally {
    monitor.stop()
  }
})

test('ConnectionMonitor inicia listeners y respeta start/stop', () => {
  const env = createFakeEnvironment(true)
  const monitor = createConnectionMonitor({ environment: env })
  try {
    monitor.start()
    monitor.start()
    env.emitOffline()
    strictEqual(monitor.getSnapshot().status, 'offline')
    env.emitOnline()
    strictEqual(monitor.getSnapshot().status, 'online')

    monitor.stop()
    env.emitOffline()
    strictEqual(monitor.getSnapshot().status, 'online')
  } finally {
    monitor.stop()
  }
})

test('el sondeo de salud cambia entre servidor disponible y no disponible', async () => {
  const env = createFakeEnvironment(true)
  let healthy = false
  const monitor = createConnectionMonitor({
    environment: env,
    healthCheck: async () => healthy,
  })
  try {
    monitor.reportResponse({ status: 503 })
    strictEqual(monitor.getSnapshot().status, 'server_unavailable')

    healthy = false
    strictEqual(await monitor.checkHealth(), false)
    strictEqual(monitor.getSnapshot().status, 'server_unavailable')

    healthy = true
    strictEqual(await monitor.checkHealth(), true)
    strictEqual(monitor.getSnapshot().status, 'online')

    monitor.start()
    healthy = false
    env.emitOnline()
    await tick()
    strictEqual(monitor.getSnapshot().status, 'server_unavailable')
  } finally {
    monitor.stop()
  }
})

test('requestManualRetry notifica a los listeners y permite desuscribirse', () => {
  const monitor: ConnectionMonitor = createConnectionMonitor({
    environment: createFakeEnvironment(true),
  })
  let calls = 0
  const unsubscribe = monitor.onManualRetry(() => {
    calls += 1
  })
  monitor.requestManualRetry()
  strictEqual(calls, 1)
  unsubscribe()
  monitor.requestManualRetry()
  strictEqual(calls, 1)
})

test('createApiHealthProbe consulta /health y clasifica éxito, error y timeout', async () => {
  const calls: string[] = []
  const probeOk = createApiHealthProbe({
    fetchImpl: (async (input: RequestInfo | URL) => {
      calls.push(String(input))
      return new Response(JSON.stringify({ status: 'ok' }), { status: 200 })
    }) as typeof fetch,
  })
  strictEqual(await probeOk(), true)
  deepStrictEqual(calls, ['/health'])

  const probeUnhealthy = createApiHealthProbe({
    fetchImpl: (async () => new Response('{}', { status: 503 })) as typeof fetch,
  })
  strictEqual(await probeUnhealthy(), false)

  const probeFailure = createApiHealthProbe({
    fetchImpl: (async () => {
      throw new TypeError('offline')
    }) as typeof fetch,
  })
  strictEqual(await probeFailure(), false)
})
