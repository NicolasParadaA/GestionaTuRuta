import { ok, strictEqual } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const ORIGIN = 'https://app.example.test'

class FakeRequest {
  readonly url: string
  readonly method: string
  readonly mode: string
  readonly destination: string

  constructor(
    input: string | { url: string; method?: string; mode?: string; destination?: string },
    init: { method?: string; mode?: string } = {},
  ) {
    const value = typeof input === 'string' ? input : input.url
    this.url = new URL(value, ORIGIN).href
    const inputMethod = typeof input === 'string' ? undefined : input.method
    const inputMode = typeof input === 'string' ? undefined : input.mode
    const inputDestination = typeof input === 'string' ? undefined : input.destination
    this.method = init.method ?? inputMethod ?? 'GET'
    this.mode = init.mode ?? inputMode ?? ''
    this.destination = inputDestination ?? ''
  }
}

type FetchEvent = {
  request: FakeRequest
  respondWith: (response: Promise<Response> | Response) => void
}

type FakeCache = {
  match: (request: string | FakeRequest) => Promise<Response | undefined>
  put: (request: string | FakeRequest, response: Response) => Promise<void>
}

function keyOf(request: string | FakeRequest): string {
  const value = typeof request === 'string' ? request : request.url
  return new URL(value, ORIGIN).pathname
}

function createWorkerHarness() {
  const source = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8')
  const cacheStores = new Map<string, Map<string, Response>>()
  const listeners = new Map<string, (event: unknown) => void>()
  const fetchCalls: string[] = []
  let online = true

  const openCache = (name: string): FakeCache => {
    let store = cacheStores.get(name)
    if (store === undefined) {
      store = new Map<string, Response>()
      cacheStores.set(name, store)
    }
    const activeStore = store
    return {
      async match(request) {
        const found = activeStore.get(keyOf(request))
        return found?.clone()
      },
      async put(request, response) {
        activeStore.set(keyOf(request), response.clone())
      },
    }
  }

  const caches = {
    open: async (name: string) => openCache(name),
    keys: async () => [...cacheStores.keys()],
    delete: async (name: string) => cacheStores.delete(name),
  }

  const fakeFetch = async (input: string | FakeRequest): Promise<Response> => {
    const path = keyOf(input)
    fetchCalls.push(path)
    if (!online) throw new TypeError('Failed to fetch')
    if (path === '/index.html' || path === '/') {
      return new Response(
        '<!doctype html><html><body><div id="root"></div><script src="/assets/index-abc.js"></script><link rel="stylesheet" href="/assets/index-abc.css"></body></html>',
        { status: 200, headers: { 'Content-Type': 'text/html' } },
      )
    }
    if (path.endsWith('.js')) {
      return new Response('export {}', { status: 200, headers: { 'Content-Type': 'text/javascript' } })
    }
    if (path.endsWith('.css')) {
      return new Response('body{}', { status: 200, headers: { 'Content-Type': 'text/css' } })
    }
    return new Response('asset', { status: 200 })
  }

  const self = {
    location: { origin: ORIGIN },
    addEventListener(type: string, listener: (event: unknown) => void) {
      listeners.set(type, listener)
    },
    async skipWaiting() {},
    clients: { async claim() {} },
  }

  runInNewContext(source, {
    self,
    caches,
    fetch: fakeFetch,
    Request: FakeRequest,
    Response,
    URL,
    console,
  })

  const dispatchInstall = async (): Promise<void> => {
    const waits: Array<Promise<unknown>> = []
    listeners.get('install')?.({
      waitUntil(promise: Promise<unknown>) {
        waits.push(promise)
      },
    })
    await Promise.all(waits)
  }

  const dispatchActivate = async (): Promise<void> => {
    const waits: Array<Promise<unknown>> = []
    listeners.get('activate')?.({
      waitUntil(promise: Promise<unknown>) {
        waits.push(promise)
      },
    })
    await Promise.all(waits)
  }

  const dispatchFetch = async (
    path: string,
    options: { mode?: string; destination?: string; method?: string } = {},
  ): Promise<{ responded: boolean; response: Response | null; request: FakeRequest }> => {
    const request = new FakeRequest(path, {
      ...(options.mode !== undefined ? { mode: options.mode } : {}),
      ...(options.method !== undefined ? { method: options.method } : {}),
    })
    const fullRequest = new FakeRequest({
      url: request.url,
      method: request.method,
      mode: request.mode,
      destination: options.destination ?? '',
    })
    let responsePromise: Promise<Response> | Response | null = null
    const event: FetchEvent = {
      request: fullRequest,
      respondWith(value) {
        responsePromise = value
      },
    }
    listeners.get('fetch')?.(event)
    if (responsePromise === null) {
      return { responded: false, response: null, request: fullRequest }
    }
    const response = await responsePromise
    return { responded: true, response, request: fullRequest }
  }

  return {
    dispatchInstall,
    dispatchActivate,
    dispatchFetch,
    fetchCalls,
    cacheStores,
    setOnline(value: boolean) {
      online = value
    },
  }
}

test('el service worker precachea shell y assets sin tocar API/auth/admin', async () => {
  const worker = createWorkerHarness()
  await worker.dispatchInstall()
  await worker.dispatchActivate()

  const shellKeys = worker.cacheStores.get('gestion-rutas-shell-v1')
  ok(shellKeys?.has('/index.html'))
  ok(shellKeys?.has('/assets/index-abc.js'))
  ok(shellKeys?.has('/assets/index-abc.css'))
  ok(worker.fetchCalls.includes('/favicon.svg'))
  ok(worker.fetchCalls.every((path) => !path.startsWith('/auth') && !path.startsWith('/trips')))

  const cacheOpen = [...worker.cacheStores.values()].flatMap((store) => [...store.keys()])
  ok(cacheOpen.some((key) => key === '/index.html'))
})

test('el service worker no intercepta ni cachea respuestas de API, auth, admin, health ni ready', async () => {
  const worker = createWorkerHarness()
  await worker.dispatchInstall()
  await worker.dispatchActivate()
  const fetchesBefore = worker.fetchCalls.length

  for (const path of [
    '/auth/me',
    '/auth/login',
    '/trips',
    '/trips/trip-1',
    '/expenses',
    '/admin/users',
    '/health',
    '/ready',
    '/sw.js',
  ]) {
    const result = await worker.dispatchFetch(path, { mode: 'cors' })
    strictEqual(result.responded, false, `${path} no debe ser interceptado`)
  }
  strictEqual(worker.fetchCalls.length, fetchesBefore)

  const post = await worker.dispatchFetch('/trips', { method: 'POST' })
  strictEqual(post.responded, false)

  const cachedKeys = [...worker.cacheStores.values()].flatMap((store) => [...store.keys()])
  ok(!cachedKeys.some((key) => key.startsWith('/auth') || key.startsWith('/trips')))
})

test('las navegaciones sin red caen a /index.html cacheado', async () => {
  const worker = createWorkerHarness()
  await worker.dispatchInstall()
  await worker.dispatchActivate()
  worker.setOnline(false)

  const offlineNavigation = await worker.dispatchFetch('/fletes', { mode: 'navigate' })
  strictEqual(offlineNavigation.responded, true)
  ok(offlineNavigation.response !== null)
  strictEqual(offlineNavigation.response?.status, 200)
  const body = await offlineNavigation.response?.text()
  ok(body?.includes('<div id="root"></div>'))

  worker.setOnline(true)
  const onlineNavigation = await worker.dispatchFetch('/creditos', { mode: 'navigate' })
  strictEqual(onlineNavigation.responded, true)
  ok(onlineNavigation.response?.ok)
})

test('los assets estáticos se cachean en runtime y se sirven sin red', async () => {
  const worker = createWorkerHarness()
  await worker.dispatchInstall()
  await worker.dispatchActivate()
  worker.setOnline(true)

  const first = await worker.dispatchFetch('/assets/chunk-xyz.js', {
    mode: 'no-cors',
    destination: 'script',
  })
  strictEqual(first.responded, true)
  strictEqual(first.response?.status, 200)

  worker.setOnline(false)
  const offline = await worker.dispatchFetch('/assets/chunk-xyz.js', {
    mode: 'no-cors',
    destination: 'script',
  })
  strictEqual(offline.responded, true)
  strictEqual(offline.response?.status, 200)
  const body = await offline.response?.text()
  strictEqual(body, 'export {}')
})

test('la versión de caché elimina cachés viejas al activar', async () => {
  const worker = createWorkerHarness()
  worker.cacheStores.set('gestion-rutas-shell-v0', new Map())
  worker.cacheStores.set('gestion-rutas-runtime-v0', new Map())
  worker.cacheStores.set('otra-cache', new Map())
  await worker.dispatchInstall()
  await worker.dispatchActivate()

  ok(!worker.cacheStores.has('gestion-rutas-shell-v0'))
  ok(!worker.cacheStores.has('gestion-rutas-runtime-v0'))
  ok(worker.cacheStores.has('otra-cache'))
  ok(worker.cacheStores.has('gestion-rutas-shell-v1'))

  await worker.dispatchFetch('/assets/chunk-nuevo.js', { destination: 'script' })
  ok(worker.cacheStores.has('gestion-rutas-runtime-v1'))
})
