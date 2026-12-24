import { RequestError, classifyError } from '../../fletes/data/errors'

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

/**
 * Translates admin action failures into clear es-CL copy without exposing internal server details.
 * Known statuses map to specific causes; everything else falls back to the action copy.
 */
export function adminUsersErrorMessageOf(error: unknown, action: AdminUsersAction): string {
  if (error instanceof RequestError && error.kind === 'http') {
    const status = error.status
    if (status === 401) return sessionExpiredMessage
    if (status === 403) return forbiddenMessage
    if (status === 404 && action !== 'create') return userNotFoundMessage

    if (action === 'create') {
      if (status === 400) return 'Revisa los datos ingresados e inténtalo de nuevo.'
      if (status === 409) return 'Ya existe una cuenta con este correo.'
      if (status === 502) return verificationSendFailedMessage
      if (status === 503) return emailNotConfiguredMessage
    }

    if (
      action === 'deactivate' &&
      status === 400 &&
      error.message.includes('Cannot deactivate your own account')
    ) {
      return 'No puedes desactivar tu propia cuenta.'
    }

    if (action === 'resetPassword' && status === 400) {
      return 'La contraseña debe tener entre 8 y 128 caracteres.'
    }

    if (action === 'resendVerification') {
      if (status === 400) {
        return error.message.includes('Email is already verified')
          ? 'El correo de este usuario ya está verificado.'
          : fallbackMessages.resendVerification
      }
      if (status === 502) return verificationSendFailedMessage
      if (status === 503) return emailNotConfiguredMessage
    }
  }

  const connectionMessage = connectivityMessageOf(error)
  if (connectionMessage !== null) return connectionMessage
  return fallbackMessages[action]
}
