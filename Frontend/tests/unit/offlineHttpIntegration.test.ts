import { deepStrictEqual, ok, rejects, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { RequestError } from '../../src/shared/api/errors'
import { fetchRead, fetchWrite } from '../../src/shared/api/http'
import { setUnauthorizedHandler } from '../../src/shared/api/sessionEvents'
import {
  createConnectionMonitor,
  setActiveConnectionMonitor,
} from '../../src/shared/offline'
import { setFuelLoadCreditPaidInApi } from '../../src/features/fletes/data/apiTripRepository'
import { createFakeEnvironment } from './offlineIntegrationHarness'

const realFetch = globalThis.fetch
const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')

function restoreGlobals(): void {
  globalThis.fetch = realFetch
  setUnauthorizedHandler(null)
  setActiveConnectionMonitor(null)
  if (navigatorDescriptor === undefined) {
    Reflect.deleteProperty(globalThis, 'navigator')
  } else {
    Object.defineProperty(globalThis, 'navigator', navigatorDescriptor)
  }
}

test('HTTP reporta 5xx y fallos de conectividad como servidor no disponible y limpia con éxito/4xx', async () => {
  try {
    const env = createFakeEnvironment(true)
    const monitor = createConnectionMonitor({ environment: env })
    setActiveConnectionMonitor(monitor)

    globalThis.fetch = (async () => new Response('{}', { status: 503 })) as typeof fetch
    const unavailable = await fetchRead('/trips')
    strictEqual(unavailable.status, 503)
    strictEqual(monitor.getSnapshot().status, 'server_unavailable')
    strictEqual(monitor.getSnapshot().browserOnline, true)

    globalThis.fetch = (async () => new Response('[]', { status: 200 })) as typeof fetch
    await fetchRead('/trips')
    strictEqual(monitor.getSnapshot().status, 'online')

    globalThis.fetch = (async () => new Response('{}', { status: 500 })) as typeof fetch
    await fetchWrite('/trips', { method: 'POST' })
    strictEqual(monitor.getSnapshot().status, 'server_unavailable')

    globalThis.fetch = (async () => new Response('{}', { status: 404 })) as typeof fetch
    await fetchRead('/trips/inexistente')
    strictEqual(monitor.getSnapshot().status, 'online')

    globalThis.fetch = (async () => {
      throw new DOMException('venció', 'TimeoutError')
    }) as typeof fetch
    await rejects(fetchRead('/trips'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'timeout')
      return true
    })
    strictEqual(monitor.getSnapshot().status, 'server_unavailable')
    strictEqual(monitor.getSnapshot().browserOnline, true)

    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    await rejects(fetchWrite('/trips', { method: 'POST' }), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'network')
      return true
    })
    strictEqual(monitor.getSnapshot().status, 'server_unavailable')

    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true,
    })
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch
    await rejects(fetchRead('/trips'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'offline')
      return true
    })
    strictEqual(monitor.getSnapshot().status, 'offline')
    monitor.stop()
  } finally {
    restoreGlobals()
  }
})

test('el endpoint de crédito protegido notifica 401 y /auth/me no', async () => {
  try {
    let notifications = 0
    setUnauthorizedHandler(() => {
      notifications += 1
    })
    globalThis.fetch = (async () => new Response('{}', { status: 401 })) as typeof fetch

    await fetchRead('/trips/t1/fuel-loads/l1/credit')
    strictEqual(notifications, 1)
    await fetchWrite('/trips/t1/fuel-loads/l1/credit', { method: 'PUT' })
    strictEqual(notifications, 2)
    await fetchRead('/auth/me')
    strictEqual(notifications, 2)
    await fetchRead('/expenses')
    strictEqual(notifications, 3)
  } finally {
    restoreGlobals()
  }
})

test('las ejecuciones con Idempotency-Key envían el encabezado sin perder los existentes', async () => {
  try {
    let capturedInit: RequestInit | undefined
    let capturedInput: RequestInfo | URL | undefined
    const injectedFetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ): Promise<Response> => {
      capturedInput = input
      capturedInit = init
      return new Response(
        JSON.stringify({
          id: 'flete-1',
          finished: true,
          fuelLoads: [
            {
              id: 'carga-1',
              odometer: 10,
              liters: 5,
              amount: 100,
              paymentMethod: 'shell',
              fuelDate: '2026-12-10',
              fuelGuide: 'G-1',
              creditPaid: true,
              creditPaidAt: '2026-12-10T12:00:00.000Z',
            },
          ],
        }),
        { status: 200 },
      )
    }) as typeof fetch

    const updated = await setFuelLoadCreditPaidInApi(
      'flete-1',
      'carga-1',
      true,
      '2026-12-10T12:00:00.000Z',
      { idempotencyKey: 'op-123', fetchImpl: injectedFetch },
    )
    strictEqual(updated.fuelLoads[0]?.creditPaid, true)
    strictEqual(String(capturedInput), '/trips/flete-1/fuel-loads/carga-1/credit')
    const headers = new Headers(capturedInit?.headers)
    strictEqual(headers.get('Idempotency-Key'), 'op-123')
    strictEqual(headers.get('Content-Type'), 'application/json')
    strictEqual(headers.get('Accept'), 'application/json')
    deepStrictEqual(JSON.parse(String(capturedInit?.body)), {
      paid: true,
      paidAt: '2026-12-10T12:00:00.000Z',
    })
  } finally {
    restoreGlobals()
  }
})
