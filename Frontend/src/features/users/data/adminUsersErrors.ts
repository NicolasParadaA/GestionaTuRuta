import { RequestError, classifyError } from '../../../shared/api/errors'
import { invalidPasswordMessage } from '../domain/adminUsers'

export const ADMIN_USERS_ERROR_CODE_HEADER = 'X-Admin-Users-Error-Code'

/** Known machine-readable codes; the header is additive, so values stay open strings. */
export const adminUsersErrorCodes = {
  invalidUserPayload: 'invalid_user_payload',
  invalidPasswordPayload: 'invalid_password_payload',
  userNotFound: 'user_not_found',
  emailTaken: 'email_taken',
  mailNotConfigured: 'mail_not_configured',
  mailSendFailed: 'mail_send_failed',
  selfDeactivationForbidden: 'self_deactivation_forbidden',
  emailAlreadyVerified: 'email_already_verified',
  forbidden: 'forbidden',
} as const

/** Normalizes the additive error-code header; missing or blank values become null. */
export function normalizeAdminUsersErrorCode(value: string | null | undefined): string | null {
  const normalized = value?.trim().toLowerCase() ?? ''
  return normalized === '' ? null : normalized
}

/** HTTP failure that preserves the stable machine-readable admin error code. */
export class AdminUsersHttpError extends RequestError {
  readonly code: string | null

  constructor(message: string, options: { status: number; code?: string | null }) {
    super('http', message, { status: options.status })
    this.name = 'AdminUsersHttpError'
    this.code = normalizeAdminUsersErrorCode(options.code)
  }
}

/** Operations whose failures are translated into specific es-CL copy. */
export type AdminUsersAction =
  | 'create'
  | 'deactivate'
  | 'reactivate'
  | 'resetPassword'
  | 'resendVerification'

export const adminUsersSuccessMessages = {
  created: 'Usuario creado. Se envió un correo de verificación.',
  deactivated: 'Usuario desactivado.',
  reactivated: 'Usuario reactivado.',
  passwordReset: 'Contraseña restablecida. Se cerraron las sesiones del usuario.',
  verificationResent: 'Se reenvió el correo de verificación.',
} as const

const offlineMessage = 'Sin conexión. Revisa tu internet e inténtalo de nuevo.'
const timeoutMessage =
  'La API tardó demasiado en responder. Revisa tu conexión e inténtalo de nuevo.'
const forbiddenMessage = 'No tienes permisos para administrar usuarios.'
const sessionExpiredMessage = 'Tu sesión expiró. Inicia sesión nuevamente.'
const emailNotConfiguredMessage =
  'El servicio de correo no está configurado. Inténtalo más tarde.'
const verificationSendFailedMessage =
  'No pudimos enviar el correo de verificación. Inténtalo de nuevo.'
const userNotFoundMessage = 'El usuario ya no existe. Recarga la lista.'

export const createUserUncertainMessage =
  'No pudimos confirmar si el usuario se creó. Actualizamos la lista; revisa antes de reintentar.'
export const createUserReconcileFailedMessage =
  'No pudimos confirmar si el usuario se creó ni actualizar la lista. Recarga la página antes de reintentar.'

const fallbackMessages: Record<AdminUsersAction, string> = {
  create: 'No pudimos crear el usuario. Inténtalo de nuevo.',
  deactivate: 'No pudimos desactivar al usuario. Inténtalo de nuevo.',
  reactivate: 'No pudimos reactivar al usuario. Inténtalo de nuevo.',
  resetPassword: 'No pudimos restablecer la contraseña. Inténtalo de nuevo.',
  resendVerification: 'No pudimos reenviar la verificación. Inténtalo de nuevo.',
}

function connectivityMessageOf(error: unknown): string | null {
  const kind = classifyError(error)
  if (kind === 'offline') return offlineMessage
  if (kind === 'timeout') return timeoutMessage
  return null
}

export type CreateUserFailureKind = 'definitive' | 'ambiguous'

/**
 * Classifies a create failure as definitive (safe to retry immediately) or ambiguous
 * (timeout/network/5xx might have committed the account, so the list must be reconciled first).
 */
export function createUserFailureKindOf(error: unknown): CreateUserFailureKind {
  if (error instanceof RequestError && error.kind === 'http') {
    const status = error.status
    const code = error instanceof AdminUsersHttpError ? error.code : null
    // 502 `mail_send_failed`: the backend created the account, failed to send the
    // verification email and already attempted to remove the account, so the outcome is
    // definitive and retrying does not need list reconciliation.
    if (code === adminUsersErrorCodes.mailSendFailed) return 'definitive'
    // 503 is returned when mail is not configured or unavailable before the create route
    // calls `createUser`, so no account was committed and retrying is safe.
    if (status === 503) return 'definitive'
    // Other 5xx responses (including 500 after a possible commit, e.g. a proxy timeout or
    // an error after `createUser` succeeded) may have created the account; they are ambiguous
    // and require reconciling the list before retrying.
    if (status !== undefined && status >= 500) return 'ambiguous'
    return 'definitive'
  }
  const kind = classifyError(error)
  return kind === 'timeout' || kind === 'offline' || kind === 'network'
    ? 'ambiguous'
    : 'definitive'
}

function messageForErrorCode(code: string | null): string | null {
  switch (code) {
    case adminUsersErrorCodes.forbidden:
      return forbiddenMessage
    case adminUsersErrorCodes.userNotFound:
      return userNotFoundMessage
    case adminUsersErrorCodes.invalidUserPayload:
      return 'Revisa los datos ingresados e inténtalo de nuevo.'
    case adminUsersErrorCodes.invalidPasswordPayload:
      return invalidPasswordMessage
    case adminUsersErrorCodes.emailTaken:
      return 'Ya existe una cuenta con este correo.'
    case adminUsersErrorCodes.selfDeactivationForbidden:
      return 'No puedes desactivar tu propia cuenta.'
    case adminUsersErrorCodes.emailAlreadyVerified:
      return 'El correo de este usuario ya está verificado.'
    case adminUsersErrorCodes.mailNotConfigured:
      return emailNotConfiguredMessage
    case adminUsersErrorCodes.mailSendFailed:
      return verificationSendFailedMessage
    default:
      return null
  }
}

/**
 * Translates admin action failures into clear es-CL copy without exposing internal server details.
 * The stable error-code header drives classification; status-only fallbacks cover older servers.
 */
export function adminUsersErrorMessageOf(error: unknown, action: AdminUsersAction): string {
  if (error instanceof RequestError && error.kind === 'http') {
    const status = error.status
    if (status === 401) return sessionExpiredMessage

    const code = error instanceof AdminUsersHttpError ? error.code : null
    const codedMessage = messageForErrorCode(code)
    if (codedMessage !== null && !(code === adminUsersErrorCodes.userNotFound && action === 'create')) {
      return codedMessage
    }

    if (status === 403) return forbiddenMessage
    if (status === 404 && action !== 'create') return userNotFoundMessage

    if (action === 'create') {
      if (status === 400) return 'Revisa los datos ingresados e inténtalo de nuevo.'
      if (status === 409) return 'Ya existe una cuenta con este correo.'
      if (status === 502) return verificationSendFailedMessage
      if (status === 503) return emailNotConfiguredMessage
    }

    if (action === 'resendVerification') {
      if (status === 502) return verificationSendFailedMessage
      if (status === 503) return emailNotConfiguredMessage
    }
  }

  const connectionMessage = connectivityMessageOf(error)
  if (connectionMessage !== null) return connectionMessage
  return fallbackMessages[action]
}
