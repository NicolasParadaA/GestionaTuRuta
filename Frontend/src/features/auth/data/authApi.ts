import { RequestError, classifyError } from '../../fletes/data/errors'
import {
  fetchRead,
  fetchWrite,
  httpRequestError,
  invalidPayloadError,
  readJsonPayload,
} from '../../fletes/data/http'
import { advanceSessionEpoch } from './sessionEvents'

/** Usuario autenticado tal como lo devuelve la API (`{ user: { username } }`). */
export type AuthUser = {
  username: string
}

export const authEndpoints = {
  login: '/auth/login',
  me: '/auth/me',
  logout: '/auth/logout',
} as const

export const invalidCredentialsMessage = 'Usuario o contraseña incorrectos'
export const sessionExpiredMessage = 'Tu sesión expiró. Inicia sesión nuevamente.'

const sessionInvalidPayloadMessage = `Failed to get session: GET ${authEndpoints.me} did not return a user`
const loginInvalidPayloadMessage = `Failed to login: POST ${authEndpoints.login} did not return a user`

/** Lee `{ user: { username } }` con la misma tolerancia que el resto de adapters. */
function asAuthUser(value: unknown): AuthUser | null {
  if (typeof value !== 'object' || value === null) return null

  const user = (value as Record<string, unknown>)['user']
  if (typeof user !== 'object' || user === null) return null

  const username = (user as Record<string, unknown>)['username']
  if (typeof username !== 'string' || username.trim() === '') return null

  return { username }
}

/**
 * Consulta la sesión actual (`GET /auth/me`). Un 401 es la respuesta normal sin sesión y se
 * representa como `null`; los demás fallos se conservan clasificados para que el gate muestre
 * un error con reintento en vez de tratar una caída de red como cierre de sesión.
 */
export async function fetchCurrentUser(): Promise<AuthUser | null> {
  const response = await fetchRead(authEndpoints.me, {
    headers: { Accept: 'application/json' },
  })

  if (response.status === 401) return null
  if (!response.ok) {
    throw httpRequestError(
      `Failed to get session: GET ${authEndpoints.me} responded ${response.status}`,
      response.status,
    )
  }

  const payload = await readJsonPayload(response, sessionInvalidPayloadMessage)
  const user = asAuthUser(payload)
  if (user === null) throw invalidPayloadError(sessionInvalidPayloadMessage)
  return user
}

/**
 * Inicia sesión con `POST /auth/login`. Un 401/400 se conserva como `RequestError` HTTP para que
 * la pantalla muestre «Usuario o contraseña incorrectos» sin distinguir usuario de contraseña.
 */
export async function loginWithCredentials(
  username: string,
  password: string,
): Promise<AuthUser> {
  const response = await fetchWrite(authEndpoints.login, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ username, password }),
  })

  if (!response.ok) {
    throw httpRequestError(
      `Failed to login: POST ${authEndpoints.login} responded ${response.status}`,
      response.status,
    )
  }

  const payload = await readJsonPayload(response, loginInvalidPayloadMessage)
  const user = asAuthUser(payload)
  if (user === null) throw invalidPayloadError(loginInvalidPayloadMessage)
  advanceSessionEpoch()
  return user
}

/** Cierra la sesión en la API (`POST /auth/logout`), que limpia la cookie. */
export async function logoutSession(): Promise<void> {
  const response = await fetchWrite(authEndpoints.logout, {
    method: 'POST',
    headers: { Accept: 'application/json' },
  })

  if (!response.ok) {
    throw httpRequestError(
      `Failed to logout: POST ${authEndpoints.logout} responded ${response.status}`,
      response.status,
    )
  }

  advanceSessionEpoch()
}

/** Copia en es-CL para el fallo del formulario de ingreso. */
export function loginErrorMessageOf(error: unknown): string {
  if (
    error instanceof RequestError &&
    error.kind === 'http' &&
    (error.status === 401 || error.status === 400)
  ) {
    return invalidCredentialsMessage
  }

  const kind = classifyError(error)
  if (kind === 'offline') return 'Sin conexión. Revisa tu internet e inténtalo de nuevo.'
  if (kind === 'timeout') {
    return 'La API tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo.'
  }
  return 'No pudimos iniciar sesión. Inténtalo de nuevo.'
}

/** Copia en es-CL para el fallo del cierre de sesión. */
export function logoutErrorMessageOf(error: unknown): string {
  const kind = classifyError(error)
  if (kind === 'offline') return 'Sin conexión. Revisa tu internet e inténtalo de nuevo.'
  if (kind === 'timeout') {
    return 'La API tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo.'
  }
  return 'No pudimos cerrar sesión. Inténtalo de nuevo.'
}
