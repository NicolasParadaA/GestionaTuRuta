import { RequestError, classifyError } from '../../../shared/api/errors'
import {
  fetchRead,
  fetchWrite,
  httpRequestError,
  invalidPayloadError,
  readJsonPayload,
} from '../../../shared/api/http'
import { advanceSessionEpoch } from '../../../shared/api/sessionEvents'
import {
  assertLogoutAllowed,
  clearCachedSessionOnly,
  clearLocalAccountAfterLogout,
  isOfflineConnectivityFailure,
  isOfflineLogoutBlockedError,
  persistCachedSession,
  readCachedSession,
} from './offlineSession'

/** Usuario autenticado tal como lo devuelve la API (`{ user: { id, name, email, role, emailVerified } }`). */
export type AuthUser = {
  id: string
  name: string
  email: string
  role: string
  emailVerified: boolean
}

export const authEndpoints = {
  login: '/auth/login',
  me: '/auth/me',
  logout: '/auth/logout',
  forgotPassword: '/auth/forgot-password',
  resetPassword: '/auth/reset-password',
  verifyEmail: '/auth/verify-email',
} as const

export const invalidCredentialsMessage = 'Correo o contraseña incorrectos'
export const sessionExpiredMessage = 'Tu sesión expiró. Inicia sesión nuevamente.'
export const emailNotVerifiedMessage =
  'Debes verificar tu correo antes de iniciar sesión. Revisa tu bandeja de entrada.'
export const userDisabledMessage = 'Tu cuenta está desactivada. Contacta al administrador.'

const sessionInvalidPayloadMessage = `Failed to get session: GET ${authEndpoints.me} did not return a user`
const loginInvalidPayloadMessage = `Failed to login: POST ${authEndpoints.login} did not return a user`
const forgotInvalidPayloadMessage = `Failed to request password reset: POST ${authEndpoints.forgotPassword} did not return ok`
const resetInvalidPayloadMessage = `Failed to reset password: POST ${authEndpoints.resetPassword} did not return ok`
const verifyInvalidPayloadMessage = `Failed to verify email: POST ${authEndpoints.verifyEmail} did not return ok`

/** Lee `{ user: { id, name, email, role, emailVerified } }` con validación de tipos. */
function asAuthUser(value: unknown): AuthUser | null {
  if (typeof value !== 'object' || value === null) return null

  const user = (value as Record<string, unknown>)['user']
  if (typeof user !== 'object' || user === null) return null

  const record = user as Record<string, unknown>
  const id = record['id']
  const name = record['name']
  const email = record['email']
  const role = record['role']
  const emailVerified = record['emailVerified']

  if (typeof id !== 'string' || id.trim() === '') return null
  if (typeof name !== 'string') return null
  if (typeof email !== 'string' || email.trim() === '') return null
  if (typeof role !== 'string' || role.trim() === '') return null
  if (typeof emailVerified !== 'boolean') return null

  return { id, name, email, role, emailVerified }
}

/** `true` para la respuesta `{ ok: true }` de las operaciones de correo y contraseña. */
function isOkPayload(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  return (value as Record<string, unknown>)['ok'] === true
}

async function readOkPayload(response: Response, invalidMessage: string): Promise<void> {
  const payload = await readJsonPayload(response, invalidMessage)
  if (!isOkPayload(payload)) throw invalidPayloadError(invalidMessage)
}

/** Extrae `error.message` del sobre de error para distinguir motivos sin exponer el cuerpo. */
async function responseErrorMessage(response: Response): Promise<string> {
  try {
    const payload: unknown = await response.json()
    if (typeof payload !== 'object' || payload === null) return ''
    const error = (payload as Record<string, unknown>)['error']
    if (typeof error !== 'object' || error === null) return ''
    const message = (error as Record<string, unknown>)['message']
    return typeof message === 'string' ? message : ''
  } catch {
    return ''
  }
}

async function httpErrorWithBody(baseMessage: string, response: Response): Promise<RequestError> {
  const serverMessage = await responseErrorMessage(response)
  const message = serverMessage === '' ? baseMessage : `${baseMessage}: ${serverMessage}`
  return new RequestError('http', message, { status: response.status })
}

const offlineMessage = 'Sin conexión. Revisa tu internet e inténtalo de nuevo.'
const timeoutMessage =
  'La API tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo.'

/** Copia de conexión común; `null` para errores HTTP o payloads ya tratados por cada flujo. */
function connectivityMessageOf(error: unknown): string | null {
  const kind = classifyError(error)
  if (kind === 'offline') return offlineMessage
  if (kind === 'timeout') return timeoutMessage
  return null
}

/**
 * Consulta la sesión actual (`GET /auth/me`). Un 401 es la respuesta normal sin sesión y se
 * representa como `null`; los demás fallos se conservan clasificados para que el gate muestre
 * un error con reintento en vez de tratar una caída de red como cierre de sesión.
 */
export async function fetchCurrentUser(): Promise<AuthUser | null> {
  try {
    const response = await fetchRead(authEndpoints.me, {
      headers: { Accept: 'application/json' },
    })

    if (response.status === 401) {
      await clearCachedSessionOnly()
      return null
    }
    if (!response.ok) {
      throw httpRequestError(
        `Failed to get session: GET ${authEndpoints.me} responded ${response.status}`,
        response.status,
      )
    }

    const payload = await readJsonPayload(response, sessionInvalidPayloadMessage)
    const user = asAuthUser(payload)
    if (user === null) throw invalidPayloadError(sessionInvalidPayloadMessage)
    await persistCachedSession(user)
    return user
  } catch (error) {
    if (isOfflineConnectivityFailure(error)) {
      const cached = await readCachedSession()
      if (cached !== null) return { ...cached.user }
    }
    throw error
  }
}

/**
 * Inicia sesión con `POST /auth/login` usando correo y contraseña. Un 401/400 se conserva como
 * `RequestError` HTTP para mostrar «Correo o contraseña incorrectos»; un 403 conserva el mensaje
 * del servidor para distinguir correo sin verificar de cuenta desactivada.
 */
export async function loginWithCredentials(
  email: string,
  password: string,
): Promise<AuthUser> {
  const response = await fetchWrite(authEndpoints.login, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email: email.trim(), password }),
  })

  if (!response.ok) {
    throw await httpErrorWithBody(
      `Failed to login: POST ${authEndpoints.login} responded ${response.status}`,
      response,
    )
  }

  const payload = await readJsonPayload(response, loginInvalidPayloadMessage)
  const user = asAuthUser(payload)
  if (user === null) throw invalidPayloadError(loginInvalidPayloadMessage)
  await persistCachedSession(user)
  advanceSessionEpoch()
  return user
}

/** Cierra la sesión en la API (`POST /auth/logout`), que limpia la cookie. */
export async function logoutSession(): Promise<void> {
  const accountId = await assertLogoutAllowed()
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
  await clearLocalAccountAfterLogout(accountId)
}

/** Solicita el correo de recuperación (`POST /auth/forgot-password`). */
export async function requestPasswordReset(email: string): Promise<void> {
  const response = await fetchWrite(authEndpoints.forgotPassword, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email: email.trim() }),
  })

  if (!response.ok) {
    throw await httpErrorWithBody(
      `Failed to request password reset: POST ${authEndpoints.forgotPassword} responded ${response.status}`,
      response,
    )
  }

  await readOkPayload(response, forgotInvalidPayloadMessage)
}

/** Restablece la contraseña con el token del correo (`POST /auth/reset-password`). */
export async function resetPassword(token: string, password: string): Promise<void> {
  const response = await fetchWrite(authEndpoints.resetPassword, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ token: token.trim(), password }),
  })

  if (!response.ok) {
    throw await httpErrorWithBody(
      `Failed to reset password: POST ${authEndpoints.resetPassword} responded ${response.status}`,
      response,
    )
  }

  await readOkPayload(response, resetInvalidPayloadMessage)
  advanceSessionEpoch()
}

/** Verifica el correo con el token del enlace (`POST /auth/verify-email`). */
export async function verifyEmail(token: string): Promise<void> {
  const response = await fetchWrite(authEndpoints.verifyEmail, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ token: token.trim() }),
  })

  if (!response.ok) {
    throw await httpErrorWithBody(
      `Failed to verify email: POST ${authEndpoints.verifyEmail} responded ${response.status}`,
      response,
    )
  }

  await readOkPayload(response, verifyInvalidPayloadMessage)
}

/** Copia en es-CL para el fallo del formulario de ingreso. */
export function loginErrorMessageOf(error: unknown): string {
  if (error instanceof RequestError && error.kind === 'http') {
    if (error.status === 401 || error.status === 400) return invalidCredentialsMessage
    if (error.status === 403) {
      if (error.message.includes('Email not verified')) return emailNotVerifiedMessage
      if (error.message.includes('User is disabled')) return userDisabledMessage
    }
  }

  const connectionMessage = connectivityMessageOf(error)
  if (connectionMessage !== null) return connectionMessage
  return 'No pudimos iniciar sesión. Inténtalo de nuevo.'
}

/** Copia en es-CL para el fallo del cierre de sesión. */
export function logoutErrorMessageOf(error: unknown): string {
  if (isOfflineLogoutBlockedError(error)) return error.message
  const connectionMessage = connectivityMessageOf(error)
  if (connectionMessage !== null) return connectionMessage
  return 'No pudimos cerrar sesión. Inténtalo de nuevo.'
}

/** Copia en es-CL para el fallo de la solicitud de recuperación. */
export function forgotPasswordErrorMessageOf(error: unknown): string {
  if (error instanceof RequestError && error.kind === 'http') {
    if (error.status === 400) return 'Ingresa un correo válido.'
    if (error.status === 503) {
      return 'El servicio de correo no está configurado. Inténtalo más tarde.'
    }
  }

  const connectionMessage = connectivityMessageOf(error)
  if (connectionMessage !== null) return connectionMessage
  return 'No pudimos enviar la solicitud. Inténtalo de nuevo.'
}

/** Copia en es-CL para el fallo del formulario de nueva contraseña. */
export function resetPasswordErrorMessageOf(error: unknown): string {
  if (error instanceof RequestError && error.kind === 'http' && error.status === 400) {
    if (error.message.includes('Password must be between 8 and 128 characters')) {
      return 'La contraseña debe tener entre 8 y 128 caracteres.'
    }
    return 'El enlace para restablecer la contraseña no es válido o expiró. Solicita uno nuevo.'
  }

  const connectionMessage = connectivityMessageOf(error)
  if (connectionMessage !== null) return connectionMessage
  return 'No pudimos restablecer la contraseña. Inténtalo de nuevo.'
}

/** Copia en es-CL para el fallo de la verificación de correo. */
export function verifyEmailErrorMessageOf(error: unknown): string {
  if (
    error instanceof RequestError &&
    error.kind === 'http' &&
    (error.status === 400 || error.status === 401 || error.status === 404)
  ) {
    return 'El enlace de verificación no es válido o expiró. Pide al administrador que te envíe uno nuevo.'
  }

  const connectionMessage = connectivityMessageOf(error)
  if (connectionMessage !== null) return connectionMessage
  return 'No pudimos verificar tu correo. Inténtalo de nuevo.'
}
