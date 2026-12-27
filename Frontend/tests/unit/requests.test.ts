import { deepStrictEqual, ok, rejects, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  RequestError,
  actionErrorOf,
  classifyError,
  loadErrorMessageOf,
} from '../../src/shared/api/errors'
import {
  actionMessages,
  expenseActionErrorOf,
  lockedActionError,
} from '../../src/features/fletes/data/actionErrors'
import {
  READ_TIMEOUT_MS,
  WRITE_TIMEOUT_MS,
  fetchRead,
  fetchWrite,
  readJsonPayload,
} from '../../src/shared/api/http'
import {
  createTripInApi,
  getTripFromApi,
  listTripsFromApi,
} from '../../src/features/fletes/data/apiTripRepository'

const realFetch = globalThis.fetch
const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
const realTimeout = AbortSignal.timeout

function stubFetch(implementation: typeof fetch): void {
  globalThis.fetch = implementation
}

function stubOnline(online: boolean): void {
  Object.defineProperty(globalThis, 'navigator', {
    value: { onLine: online },
    configurable: true,
  })
}

function restoreGlobals(): void {
  globalThis.fetch = realFetch
  AbortSignal.timeout = realTimeout
  if (navigatorDescriptor === undefined) {
    Reflect.deleteProperty(globalThis, 'navigator')
  } else {
    Object.defineProperty(globalThis, 'navigator', navigatorDescriptor)
  }
}

test('classifyError distingue offline, timeout, network, http, invalid y locked', () => {
  try {
    stubOnline(true)
    strictEqual(classifyError(new RequestError('http', 'fallo', { status: 500 })), 'http')
    strictEqual(classifyError(new RequestError('invalid', 'forma')), 'invalid')
    strictEqual(classifyError(new RequestError('locked', 'bloqueado')), 'locked')
    strictEqual(classifyError(new DOMException('venció', 'TimeoutError')), 'timeout')
    strictEqual(classifyError(new DOMException('abortado', 'AbortError')), 'timeout')
    strictEqual(classifyError(new TypeError('Failed to fetch')), 'network')

    stubOnline(false)
    strictEqual(classifyError(new TypeError('Failed to fetch')), 'offline')
  } finally {
    restoreGlobals()
  }
})

test('loadErrorMessageOf usa copias distintas para offline, timeout y error genérico', () => {
  try {
    strictEqual(
      loadErrorMessageOf(new RequestError('offline', 'sin red')),
      'Sin conexión. Revisa tu internet e inténtalo de nuevo.',
    )
    strictEqual(
      loadErrorMessageOf(new RequestError('timeout', 'tarde')),
      'La API tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo.',
    )
    for (const error of [
      new RequestError('network', 'red'),
      new RequestError('http', 'servidor', { status: 500 }),
      new RequestError('invalid', 'forma'),
    ]) {
      strictEqual(
        loadErrorMessageOf(error),
        'Revisa tu conexión e inténtalo de nuevo. Tus datos guardados siguen ahí.',
      )
    }

    stubOnline(false)
    strictEqual(
      loadErrorMessageOf(new TypeError('Failed to fetch')),
      'Sin conexión. Revisa tu internet e inténtalo de nuevo.',
    )
  } finally {
    restoreGlobals()
  }
})

test('actionErrorOf, mensajes de acción y error bloqueado preservan la copia es-CL', () => {
  try {
    stubOnline(true)
    deepStrictEqual(actionErrorOf(new RequestError('http', 'x', { status: 500 }), 'Guardar falló'), {
      kind: 'http',
      message: 'Guardar falló',
    })
    deepStrictEqual(actionErrorOf(new RequestError('offline', 'x'), 'Guardar falló'), {
      kind: 'offline',
      message: 'Sin conexión. Guardar falló',
    })
    deepStrictEqual(actionErrorOf(new RequestError('timeout', 'x'), 'Guardar falló'), {
      kind: 'timeout',
      message: 'La API tardó demasiado en responder. Guardar falló',
    })
    deepStrictEqual(lockedActionError(), {
      kind: 'locked',
      message:
        'Este gasto pertenece a un flete terminado. Reabre el flete para editarlo o eliminarlo.',
    })
    deepStrictEqual(
      expenseActionErrorOf(new RequestError('http', 'x', { status: 409 }), actionMessages.saveExpense),
      lockedActionError(),
    )
    deepStrictEqual(
      expenseActionErrorOf(new RequestError('http', 'x', { status: 500 }), actionMessages.deleteExpense),
      { kind: 'http', message: actionMessages.deleteExpense },
    )
    strictEqual(
      actionMessages.saveTrip,
      'No pudimos guardar el flete. Tus datos siguen en pantalla; inténtalo de nuevo.',
    )
    strictEqual(
      actionMessages.saveTripExpenses,
      'El flete quedó guardado, pero no pudimos guardar sus gastos. Inténtalo de nuevo.',
    )
    strictEqual(
      actionMessages.saveExpense,
      'No pudimos guardar el gasto. Tus datos siguen en pantalla; inténtalo de nuevo.',
    )
    strictEqual(
      actionMessages.deleteExpense,
      'No pudimos eliminar el gasto. Inténtalo de nuevo.',
    )
    strictEqual(actionMessages.finishTrip, 'No pudimos terminar el flete. Inténtalo de nuevo.')
    strictEqual(actionMessages.reopenTrip, 'No pudimos reabrir el flete. Inténtalo de nuevo.')
  } finally {
    restoreGlobals()
  }
})

test('fetchRead y fetchWrite usan AbortSignal.timeout con 20 s y 30 s', async () => {
  const captured: number[] = []
  try {
    AbortSignal.timeout = ((milliseconds: number): AbortSignal => {
      captured.push(milliseconds)
      return new AbortController().signal
    }) as typeof AbortSignal.timeout
    let signals: Array<AbortSignal | null | undefined> = []
    stubFetch((async (_input, init) => {
      signals.push(init?.signal)
      return new Response('[]', { status: 200 })
    }) as typeof fetch)

    await fetchRead('/trips')
    await fetchWrite('/trips', { method: 'POST' })

    deepStrictEqual(captured, [READ_TIMEOUT_MS, WRITE_TIMEOUT_MS])
    strictEqual(READ_TIMEOUT_MS, 20_000)
    strictEqual(WRITE_TIMEOUT_MS, 30_000)
    ok(signals.every((signal) => signal instanceof AbortSignal))
  } finally {
    restoreGlobals()
  }
})

test('fetchRead clasifica timeout, offline y network al fallar fetch', async () => {
  try {
    stubOnline(true)
    stubFetch((async () => {
      throw new DOMException('venció', 'TimeoutError')
    }) as typeof fetch)
    await rejects(fetchRead('/trips'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'timeout')
      return true
    })

    stubFetch((async () => {
      throw new TypeError('Failed to fetch')
    }) as typeof fetch)
    await rejects(fetchWrite('/trips', { method: 'POST' }), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'network')
      return true
    })

    stubOnline(false)
    await rejects(fetchRead('/trips'), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'offline')
      return true
    })
  } finally {
    restoreGlobals()
  }
})

test('los repositorios preservan 404, fallos HTTP, payload inválido y el parseo tolerante', async () => {
  try {
    stubOnline(true)

    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'no existe' } }), {
        status: 404,
      })) as typeof fetch)
    strictEqual(await getTripFromApi('inexistente'), null)

    stubFetch((async () =>
      new Response(JSON.stringify({ error: { message: 'fallo' } }), {
        status: 500,
      })) as typeof fetch)
    await rejects(listTripsFromApi(), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'http')
      strictEqual(error.status, 500)
      return true
    })

    stubFetch((async () => new Response('{no-json', { status: 200 })) as typeof fetch)
    await rejects(listTripsFromApi(), (error: unknown) => {
      ok(error instanceof RequestError)
      strictEqual(error.kind, 'invalid')
      return true
    })

    stubFetch((async () =>
      new Response(
        JSON.stringify([
          {
            id: 'flete-1',
            origin: 'Maipú',
            destination: 'Rancagua',
            deliveryDate: '2026-05-15',
            fuelLoads: [],
          },
          { sinId: true },
        ]),
        { status: 200 },
      )) as typeof fetch)
    const trips = await listTripsFromApi()
    strictEqual(trips.length, 1)
    strictEqual(trips[0]?.id, 'flete-1')
    strictEqual(trips[0]?.origin, 'Maipú')

    stubFetch((async () =>
      new Response(JSON.stringify({ id: 'flete-nuevo', origin: 'Maipú' }), {
        status: 201,
      })) as typeof fetch)
    const created = await createTripInApi({
      ...(trips[0] as NonNullable<(typeof trips)[number]>),
      id: 'flete-nuevo',
    })
    strictEqual(created.id, 'flete-nuevo')
  } finally {
    restoreGlobals()
  }
})

test('readJsonPayload clasifica timeout de lectura y cuerpo inválido', async () => {
  const timeoutBody = {
    json: async () => {
      throw new DOMException('venció', 'TimeoutError')
    },
  } as unknown as Response
  await rejects(readJsonPayload(timeoutBody, 'sin cuerpo'), (error: unknown) => {
    ok(error instanceof RequestError)
    strictEqual(error.kind, 'timeout')
    return true
  })

  const invalidBody = {
    json: async () => {
      throw new SyntaxError('JSON inválido')
    },
  } as unknown as Response
  await rejects(readJsonPayload(invalidBody, 'sin cuerpo'), (error: unknown) => {
    ok(error instanceof RequestError)
    strictEqual(error.kind, 'invalid')
    return true
  })
})
