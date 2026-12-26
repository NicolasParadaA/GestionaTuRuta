import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import { hashPassword } from 'better-auth/crypto'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { authAccounts, authUsers } from '../../src/features/auth/schema.js'
import type { MailMessage, Mailer } from '../../src/features/auth/mailer.js'

/**
 * Credenciales y entorno de autenticación exclusivos de pruebas.
 * No se usan en producción: cada app de prueba valida su propio entorno AUTH_*.
 */
export const TEST_AUTH_USER_ID = 'test-user-conductor'
export const TEST_AUTH_USER_NAME = 'Conductor'
export const TEST_AUTH_EMAIL = 'conductor@example.test'
export const TEST_AUTH_PASSWORD = 'clave-de-prueba'
export const TEST_AUTH_SESSION_SECRET =
  'test-session-secret-with-at-least-32-characters'
export const TEST_AUTH_BASE_URL = 'http://localhost:5173'

const SMTP_ENV_KEYS = [
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_SECURE',
  'SMTP_USER',
  'SMTP_PASS',
  'SMTP_FROM',
] as const

export interface TestAuthEnvOverrides {
  AUTH_SESSION_SECRET?: string | undefined
  AUTH_BASE_URL?: string | undefined
}

/** Configura el entorno AUTH_* para las apps creadas por las pruebas existentes. */
export function installTestAuthEnv(overrides: TestAuthEnvOverrides = {}): void {
  process.env.AUTH_SESSION_SECRET =
    overrides.AUTH_SESSION_SECRET ?? TEST_AUTH_SESSION_SECRET
  process.env.AUTH_BASE_URL = overrides.AUTH_BASE_URL ?? TEST_AUTH_BASE_URL
  delete process.env.AUTH_USERNAME
  delete process.env.AUTH_PASSWORD_HASH
  for (const key of SMTP_ENV_KEYS) {
    delete process.env[key]
  }
}

export interface SeedTestUserOptions {
  id?: string | undefined
  name?: string | undefined
  email?: string | undefined
  password?: string | undefined
  role?: string | undefined
  emailVerified?: boolean | undefined
  banned?: boolean | undefined
  banReason?: string | null | undefined
  banExpires?: Date | null | undefined
}

let cachedDefaultPasswordHash: Promise<string> | undefined

function defaultPasswordHash(): Promise<string> {
  cachedDefaultPasswordHash ??= hashPassword(TEST_AUTH_PASSWORD)
  return cachedDefaultPasswordHash
}

export async function seedTestUser(
  database: PostgresJsDatabase,
  options: SeedTestUserOptions = {},
): Promise<{ id: string; email: string; password: string }> {
  const id = options.id ?? TEST_AUTH_USER_ID
  const email = (options.email ?? TEST_AUTH_EMAIL).toLowerCase()
  const password = options.password ?? TEST_AUTH_PASSWORD
  const passwordHash =
    options.password === undefined
      ? await defaultPasswordHash()
      : await hashPassword(options.password)
  const now = new Date()

  await database.insert(authUsers).values({
    id,
    name: options.name ?? TEST_AUTH_USER_NAME,
    email,
    emailVerified: options.emailVerified ?? true,
    role: options.role ?? 'user',
    banned: options.banned ?? false,
    banReason: options.banReason ?? null,
    banExpires: options.banExpires ?? null,
    createdAt: now,
    updatedAt: now,
  })
  await database.insert(authAccounts).values({
    id: `${id}-credential`,
    accountId: id,
    providerId: 'credential',
    userId: id,
    password: passwordHash,
    createdAt: now,
    updatedAt: now,
  })

  return { id, email, password }
}

export async function seedDefaultTestUser(
  database: PostgresJsDatabase,
): Promise<void> {
  await seedTestUser(database)
}

export interface CapturedMailer {
  readonly mailer: Mailer
  readonly messages: MailMessage[]
}

export function createCapturedMailer(): CapturedMailer {
  const messages: MailMessage[] = []
  return {
    messages,
    mailer: {
      configured: true,
      async send(message: MailMessage): Promise<void> {
        messages.push(message)
      },
    },
  }
}

const defaultFetch = globalThis.fetch.bind(globalThis)

/** Realiza el login real contra el servidor de prueba y devuelve la cookie de sesión. */
export async function loginTestUser(
  baseUrl: string,
  email = TEST_AUTH_EMAIL,
  password = TEST_AUTH_PASSWORD,
): Promise<string> {
  const response = await defaultFetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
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
