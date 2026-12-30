/*
 * Service worker de la app: caché de shell y estáticos para permitir un arranque en frío sin red.
 *
 * Reglas:
 * - Solo intercepta GET del mismo origen.
 * - Nunca cachea respuestas de API/auth/admin/health/ready: esas rutas van directo a la red.
 * - Las navegaciones usan red primero y caen a /index.html cacheado cuando no hay red.
 * - Los assets estáticos usan caché primero y se guardan en runtime al visitarse.
 * - La versión de caché permite borrar cachés viejas al activar una versión nueva.
 */
const CACHE_VERSION = 'v1'
const CACHE_PREFIX = 'gestion-rutas-'
const SHELL_CACHE = `${CACHE_PREFIX}shell-${CACHE_VERSION}`
const RUNTIME_CACHE = `${CACHE_PREFIX}runtime-${CACHE_VERSION}`
const SHELL_URL = '/index.html'
const PRECACHE_URLS = [
  '/favicon.svg',
  '/fonts/roboto-latin-400-normal.woff2',
  '/fonts/roboto-latin-500-normal.woff2',
  '/fonts/roboto-latin-700-normal.woff2',
]
const NETWORK_ONLY_PREFIXES = ['/auth', '/trips', '/expenses', '/admin', '/health', '/ready']

function matchesPrefix(pathname, prefix) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

function isNetworkOnly(pathname) {
  if (pathname === '/sw.js') return true
  return NETWORK_ONLY_PREFIXES.some((prefix) => matchesPrefix(pathname, prefix))
}

function isStaticAsset(pathname, destination) {
  if (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/fonts/') ||
    pathname === '/favicon.svg' ||
    pathname === '/favicon.ico' ||
    pathname === '/favicon.png'
  ) {
    return true
  }
  return (
    destination === 'script' ||
    destination === 'style' ||
    destination === 'font' ||
    destination === 'image'
  )
}

function assetUrlsFromHtml(html) {
  const urls = new Set()
  const pattern = /(?:src|href)="(\/assets\/[^"]+)"/g
  let match = pattern.exec(html)
  while (match !== null) {
    urls.add(match[1])
    match = pattern.exec(html)
  }
  return [...urls]
}

async function cacheIfOk(cache, key, response) {
  if (response !== undefined && response.ok) {
    try {
      await cache.put(key, response.clone())
    } catch {
      // Almacenar una copia es best-effort; la respuesta original sigue al cliente.
    }
  }
}

async function precacheShell() {
  const cache = await caches.open(SHELL_CACHE)
  try {
    const response = await fetch(new Request(SHELL_URL, { cache: 'reload' }))
    if (response.ok) {
      let html = ''
      try {
        html = await response.clone().text()
      } catch {
        html = ''
      }
      await cacheIfOk(cache, SHELL_URL, response)
      for (const assetUrl of assetUrlsFromHtml(html)) {
        try {
          const assetResponse = await fetch(new Request(assetUrl, { cache: 'reload' }))
          await cacheIfOk(cache, assetUrl, assetResponse)
        } catch {
          // Un asset que falle no impide instalar el service worker.
        }
      }
    }
  } catch {
    // Sin red en la instalación: el shell se actualizará cuando vuelva la conexión.
  }

  await Promise.all(
    PRECACHE_URLS.map(async (url) => {
      try {
        const response = await fetch(new Request(url, { cache: 'reload' }))
        await cacheIfOk(cache, url, response)
      } catch {
        // Fuente o favicon ausente: se reintentará en runtime.
      }
    }),
  )
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      await precacheShell()
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(
        keys
          .filter(
            (key) =>
              key.startsWith(CACHE_PREFIX) &&
              key !== SHELL_CACHE &&
              key !== RUNTIME_CACHE,
          )
          .map((key) => caches.delete(key)),
      )
      await self.clients.claim()
    })(),
  )
})

async function cachedShell() {
  const cache = await caches.open(SHELL_CACHE)
  return (await cache.match(SHELL_URL)) || (await cache.match('/')) || null
}

async function handleNavigation(request) {
  try {
    const response = await fetch(request)
    if (response.ok) {
      try {
        const cache = await caches.open(SHELL_CACHE)
        await cache.put(SHELL_URL, response.clone())
      } catch {
        // Si falla la actualización del shell, la respuesta de red sigue siendo válida.
      }
      return response
    }
    const fallback = await cachedShell()
    return fallback || response
  } catch {
    const fallback = await cachedShell()
    if (fallback !== null) return fallback
    return new Response('Sin conexión', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }
}

async function handleStaticAsset(request) {
  const runtime = await caches.open(RUNTIME_CACHE)
  const cached = await runtime.match(request)
  if (cached !== undefined) return cached
  const shell = await caches.open(SHELL_CACHE)
  const precached = await shell.match(request)
  if (precached !== undefined) return precached

  try {
    const response = await fetch(request)
    if (response.ok) {
      try {
        await runtime.put(request, response.clone())
      } catch {
        // Sin espacio o respuesta no clonable: se devuelve la respuesta de red igualmente.
      }
    }
    return response
  } catch {
    return new Response('Sin conexión', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    })
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (isNetworkOnly(url.pathname)) return

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request))
    return
  }
  if (isStaticAsset(url.pathname, request.destination)) {
    event.respondWith(handleStaticAsset(request))
  }
})
