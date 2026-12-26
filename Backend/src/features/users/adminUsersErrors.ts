import type { NextFunction, Response } from 'express'
import { readAuthError } from '../auth/index.js'

const INVALID_USER_PAYLOAD_BODY = { error: { message: 'Invalid user payload' } }
const INVALID_PASSWORD_PAYLOAD_BODY = { error: { message: 'Invalid password payload' } }
const USER_NOT_FOUND_BODY = { error: { message: 'User not found' } }
const DUPLICATE_EMAIL_BODY = {
  error: { message: 'An account with this email already exists' },
}
const EMAIL_NOT_CONFIGURED_BODY = {
  error: { message: 'Email service is not configured' },
}
const VERIFICATION_SEND_FAILED_BODY = {
  error: { message: 'Could not send verification email' },
}
const CANNOT_DEACTIVATE_SELF_BODY = {
  error: { message: 'Cannot deactivate your own account' },
}
const EMAIL_ALREADY_VERIFIED_BODY = {
  error: { message: 'Email is already verified' },
}
const FORBIDDEN_BODY = { error: { message: 'Forbidden' } }

const ADMIN_USERS_ERROR_CODE_HEADER = 'X-Admin-Users-Error-Code'

export const ADMIN_USERS_ERROR_CODES = {
  invalidUserPayload: 'invalid_user_payload',
  invalidPasswordPayload: 'invalid_password_payload',
  userNotFound: 'user_not_found',
  emailTaken: 'email_taken',
  mailNotConfigured: 'mail_not_configured',
  mailSendFailed: 'mail_send_failed',
  selfDeactivationForbidden: 'self_deactivation_forbidden',
  emailAlreadyVerified: 'email_already_verified',
  forbidden: 'forbidden',
  unexpectedError: 'unexpected_error',
} as const

export const ADMIN_USERS_ERROR_BODIES = {
  invalidUserPayload: INVALID_USER_PAYLOAD_BODY,
  invalidPasswordPayload: INVALID_PASSWORD_PAYLOAD_BODY,
  userNotFound: USER_NOT_FOUND_BODY,
  emailTaken: DUPLICATE_EMAIL_BODY,
  mailNotConfigured: EMAIL_NOT_CONFIGURED_BODY,
  mailSendFailed: VERIFICATION_SEND_FAILED_BODY,
  selfDeactivationForbidden: CANNOT_DEACTIVATE_SELF_BODY,
  emailAlreadyVerified: EMAIL_ALREADY_VERIFIED_BODY,
  forbidden: FORBIDDEN_BODY,
} as const

export function sendAdminError(
  res: Response,
  status: number,
  code: string,
  body: { error: { message: string } },
): void {
  res.setHeader(ADMIN_USERS_ERROR_CODE_HEADER, code)
  res.status(status).json(body)
}

export function isDuplicateAuthError(error: unknown): boolean {
  const authError = readAuthError(error)
  return (
    authError.code === 'USER_ALREADY_EXISTS' ||
    authError.code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL'
  )
}

export function sendAdminAuthError(
  error: unknown,
  res: Response,
  next: NextFunction,
): void {
  const authError = readAuthError(error)
  if (authError.statusCode === 404 || authError.code === 'USER_NOT_FOUND') {
    sendAdminError(res, 404, ADMIN_USERS_ERROR_CODES.userNotFound, USER_NOT_FOUND_BODY)
    return
  }
  if (authError.statusCode === 403) {
    sendAdminError(res, 403, ADMIN_USERS_ERROR_CODES.forbidden, FORBIDDEN_BODY)
    return
  }
  res.setHeader(ADMIN_USERS_ERROR_CODE_HEADER, ADMIN_USERS_ERROR_CODES.unexpectedError)
  next(error)
}
