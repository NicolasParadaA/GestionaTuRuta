import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'

/**
 * Credenciales y entorno de autenticación exclusivos de pruebas.
 * No se usan en producción: cada app de prueba valida su propio entorno AUTH_*.
 */
export const TEST_AUTH_USERNAME = 'conductor'
export const TEST_AUTH_PASSWORD = 'clave-de-prueba'
export const TEST_AUTH_SESSION_SECRET =
  'test-session-secret-with-at-least-32-characters'
export const TEST_AUTH_PASSWORD_HASH =
  'scrypt$md1IVAb3cgRw0VkL4gqEqQ$jrSP4GWYSNxhIC_HNAyLl6hkFK1UJ4ASipTa2ejfrmKLQ_lM77k4mt1sIHU4gJHrkZB3poSpo3NaMPzXBxONQw'

const defaultFetch = globalThis.fetch.bind(globalThis)

/** Configura el entorno AUTH_* para las apps creadas por las pruebas existentes. */
export function installTestAuthEnv(
  overrides: Partial<
    Record<'AUTH_USERNAME' | 'AUTH_PASSWORD_HASH' | 'AUTH_SESSION_SECRET', string>
  > = {},
): void {
  process.env.AUTH_USERNAME = overrides.AUTH_USERNAME ?? TEST_AUTH_USERNAME
  process.env.AUTH_PASSWORD_HASH = overrides.AUTH_PASSWORD_HASH ?? TEST_AUTH_PASSWORD_HASH
  process.env.AUTH_SESSION_SECRET =
    overrides.AUTH_SESSION_SECRET ?? TEST_AUTH_SESSION_SECRET
}

/** Realiza el login real contra el servidor de prueba y devuelve la cookie de sesión. */
export async function loginTestUser(
  baseUrl: string,
  username = TEST_AUTH_USERNAME,
  password = TEST_AUTH_PASSWORD,
): Promise<string> {
  const response = await defaultFetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  })
  assert.equal(response.status, 200)
  const setCookies = response.headers.getSetCookie?.() ?? []
  const setCookie = setCookies[0] ?? response.headers.get('set-cookie')
  assert.ok(setCookie)
  const cookiePair = setCookie.split(';')[0]
  assert.ok(cookiePair)
  return cookiePair
}

interface TestSessionScope {
  readonly cookies: Map<string, string>
  restore: () => void
}

const scopes = new WeakMap<TestContext, TestSessionScope>()

function matchingSessionCookie(
  cookies: Map<string, string>,
  url: string,
): string | undefined {
  let matched: [string, string] | undefined
  for (const entry of cookies) {
    const [baseUrl, cookie] = entry
    if (url !== baseUrl && !url.startsWith(`${baseUrl}/`) && !url.startsWith(`${baseUrl}?`)) {
      continue
    }
    if (matched === undefined || baseUrl.length > matched[0].length) matched = entry
  }
  return matched?.[1]
}

function createScopedFetch(
  scope: TestSessionScope,
  previousFetch: typeof fetch,
): typeof fetch {
  return (input, init) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const cookie = matchingSessionCookie(scope.cookies, url)
    if (cookie === undefined) return previousFetch(input, init)

    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    )
    if (headers.get('cookie') === null) headers.set('Cookie', cookie)
    if (input instanceof Request) {
      return previousFetch(new Request(input, { ...init, headers }))
    }
    return previousFetch(input, { ...init, headers })
  }
}

/**
 * Inicia sesión con el usuario de prueba y adjunta la cookie a los futuros `fetch` de ese
 * servidor solo mientras dure la prueba `t`: al terminar se restaura el `fetch` anterior y se
 * descarta el mapa acotado de cookies. Un `Cookie` explícito en la solicitud nunca se reemplaza.
 */
export async function installTestSession(
  t: TestContext,
  baseUrl: string,
): Promise<string> {
  const cookie = await loginTestUser(baseUrl)
  const existing = scopes.get(t)
  if (existing !== undefined) {
    existing.cookies.set(baseUrl, cookie)
    return cookie
  }

  const previousFetch = globalThis.fetch
  const scope: TestSessionScope = {
    cookies: new Map([[baseUrl, cookie]]),
    restore: () => undefined,
  }
  const scopedFetch = createScopedFetch(scope, previousFetch)
  globalThis.fetch = scopedFetch
  scope.restore = () => {
    scopes.delete(t)
    if (globalThis.fetch === scopedFetch) globalThis.fetch = previousFetch
  }
  scopes.set(t, scope)
  t.after(scope.restore)
  return cookie
}
