import { Router, type NextFunction, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import { sql } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { isMailerConfigured, type Mailer } from '../../auth/mailer.js'
import {
  authenticatedUserId,
  isUserDisabled,
  readAuthError,
  toPublicUser,
  type PublicUser,
} from '../../auth/routes.js'
import type { AuthInstance } from '../../auth/server.js'
import { requestHeadersFromExpress } from '../../auth/session.js'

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

export const ADMIN_USERS_ERROR_CODE_HEADER = 'X-Admin-Users-Error-Code'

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

function sendAdminError(
  res: Response,
  status: number,
  code: string,
  body: { error: { message: string } },
): void {
  res.setHeader(ADMIN_USERS_ERROR_CODE_HEADER, code)
  res.status(status).json(body)
}

const createUserSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
})

const resetPasswordSchema = z.object({
  password: z.string().min(8).max(128),
})

interface AdminUserRecord {
  id: string
  name: string
  email: string
  role: string
  emailVerified: boolean
  disabled: boolean
  createdAt: string
}

function toIsoString(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString()
  }
  if (typeof value === 'string') {
    const parsed = new Date(value)
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString()
  }
  return new Date(0).toISOString()
}

function toAdminUser(user: unknown): AdminUserRecord {
  const base = toPublicUser(user)
  const record =
    typeof user === 'object' && user !== null
      ? (user as Record<string, unknown>)
      : {}
  return {
    id: base.id,
    name: base.name,
    email: base.email,
    role: base.role,
    emailVerified: base.emailVerified,
    disabled: isUserDisabled(user),
    createdAt: toIsoString(record['createdAt']),
  }
}

function compareAdminUsers(a: AdminUserRecord, b: AdminUserRecord): number {
  if (a.createdAt > b.createdAt) return -1
  if (a.createdAt < b.createdAt) return 1
  if (a.id < b.id) return -1
  if (a.id > b.id) return 1
  return 0
}

function isDuplicateAuthError(error: unknown): boolean {
  const authError = readAuthError(error)
  return (
    authError.code === 'USER_ALREADY_EXISTS' ||
    authError.code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL'
  )
}

function sendAdminAuthError(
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

async function sendVerificationEmailForUser(
  auth: AuthInstance,
  email: string,
): Promise<void> {
  await auth.api.sendVerificationEmail({
    body: { email },
    headers: new Headers(),
  })
}

async function cleanupCreatedUser(
  auth: AuthInstance,
  headers: Headers,
  userId: string,
): Promise<void> {
  try {
    await auth.api.removeUser({ body: { userId }, headers })
    return
  } catch {
    try {
      const context = await auth.$context
      await context.internalAdapter.deleteUser(userId)
    } catch {
      // Best-effort cleanup; the caller still reports the safe send failure.
    }
  }
}

/** Requires an authenticated administrator role on already-protected routes. */
export function createRequireAdmin(): RequestHandler {
  return (_req, res, next) => {
    const authUser = res.locals['authUser'] as PublicUser | undefined
    if (authUser?.role !== 'admin') {
      sendAdminError(res, 403, ADMIN_USERS_ERROR_CODES.forbidden, FORBIDDEN_BODY)
      return
    }
    next()
  }
}

/** Admin-only account management router mounted at `/admin/users`. */
export function createAdminUsersRouter(
  auth: AuthInstance,
  mailer: Mailer,
  database: PostgresJsDatabase,
): Router {
  const router = Router()

  router.get('/', async (req, res, next) => {
    try {
      const result = await auth.api.listUsers({
        query: { sortBy: 'createdAt', sortDirection: 'desc' },
        headers: requestHeadersFromExpress(req),
      })
      const users = result.users.map(toAdminUser).sort(compareAdminUsers)
      res.status(200).json({ users })
    } catch (error) {
      sendAdminAuthError(error, res, next)
    }
  })

  router.post('/', async (req, res, next) => {
    const parsed = createUserSchema.safeParse(req.body)
    if (!parsed.success) {
      sendAdminError(res, 400, ADMIN_USERS_ERROR_CODES.invalidUserPayload, INVALID_USER_PAYLOAD_BODY)
      return
    }
    if (!isMailerConfigured(mailer)) {
      sendAdminError(res, 503, ADMIN_USERS_ERROR_CODES.mailNotConfigured, EMAIL_NOT_CONFIGURED_BODY)
      return
    }

    const name = parsed.data.name
    const email = parsed.data.email.toLowerCase()
    const password = parsed.data.password
    const headers = requestHeadersFromExpress(req)

    try {
      const context = await auth.$context
      const existing = await context.internalAdapter.findUserByEmail(email)
      if (existing !== null) {
        sendAdminError(res, 409, ADMIN_USERS_ERROR_CODES.emailTaken, DUPLICATE_EMAIL_BODY)
        return
      }

      const created = await auth.api.createUser({
        body: { name, email, password, role: 'user' },
        headers,
      })
      try {
        await sendVerificationEmailForUser(auth, email)
      } catch {
        await cleanupCreatedUser(auth, headers, created.user.id)
        sendAdminError(res, 502, ADMIN_USERS_ERROR_CODES.mailSendFailed, VERIFICATION_SEND_FAILED_BODY)
        return
      }
      res.status(201).json({ user: toAdminUser(created.user) })
    } catch (error) {
      if (isDuplicateAuthError(error)) {
        sendAdminError(res, 409, ADMIN_USERS_ERROR_CODES.emailTaken, DUPLICATE_EMAIL_BODY)
        return
      }
      sendAdminAuthError(error, res, next)
    }
  })

  router.post('/:id/deactivate', async (req, res, next) => {
    const targetId = req.params.id
    if (targetId === authenticatedUserId(res)) {
      sendAdminError(
        res,
        400,
        ADMIN_USERS_ERROR_CODES.selfDeactivationForbidden,
        CANNOT_DEACTIVATE_SELF_BODY,
      )
      return
    }

    try {
      const result = await auth.api.banUser({
        body: { userId: targetId },
        headers: requestHeadersFromExpress(req),
      })
      res.status(200).json({ user: toAdminUser(result.user) })
    } catch (error) {
      sendAdminAuthError(error, res, next)
    }
  })

  router.post('/:id/reactivate', async (req, res, next) => {
    try {
      const result = await auth.api.unbanUser({
        body: { userId: req.params.id },
        headers: requestHeadersFromExpress(req),
      })
      res.status(200).json({ user: toAdminUser(result.user) })
    } catch (error) {
      sendAdminAuthError(error, res, next)
    }
  })

  router.post('/:id/reset-password', async (req, res, next) => {
    const parsed = resetPasswordSchema.safeParse(req.body)
    if (!parsed.success) {
      sendAdminError(
        res,
        400,
        ADMIN_USERS_ERROR_CODES.invalidPasswordPayload,
        INVALID_PASSWORD_PAYLOAD_BODY,
      )
      return
    }

    const targetId = req.params.id
    try {
      const context = await auth.$context
      const hashedPassword = await context.password.hash(parsed.data.password)
      const outcome = await database.transaction(async (tx) => {
        const lockedUsers = (await tx.execute(sql`
          select id from auth_users where id = ${targetId} for update
        `)) as unknown as Array<{ id: string }>
        if (lockedUsers.length === 0) return 'not_found' as const

        const updatedAccounts = (await tx.execute(sql`
          update auth_accounts
          set password = ${hashedPassword}, updated_at = now()
          where user_id = ${targetId} and provider_id = 'credential'
          returning id
        `)) as unknown as Array<{ id: string }>
        if (updatedAccounts.length === 0) {
          throw new Error('Credential account not found')
        }

        await tx.execute(sql`
          delete from auth_sessions where user_id = ${targetId}
        `)
        return 'ok' as const
      })
      if (outcome === 'not_found') {
        sendAdminError(res, 404, ADMIN_USERS_ERROR_CODES.userNotFound, USER_NOT_FOUND_BODY)
        return
      }
      res.status(200).json({ ok: true })
    } catch (error) {
      sendAdminAuthError(error, res, next)
    }
  })

  router.post('/:id/resend-verification', async (req, res, next) => {
    const targetId = req.params.id
    const headers = requestHeadersFromExpress(req)
    try {
      const user = await auth.api.getUser({ query: { id: targetId }, headers })
      const publicUser = toPublicUser(user)
      if (publicUser.emailVerified) {
        sendAdminError(
          res,
          400,
          ADMIN_USERS_ERROR_CODES.emailAlreadyVerified,
          EMAIL_ALREADY_VERIFIED_BODY,
        )
        return
      }
      if (!isMailerConfigured(mailer)) {
        sendAdminError(
          res,
          503,
          ADMIN_USERS_ERROR_CODES.mailNotConfigured,
          EMAIL_NOT_CONFIGURED_BODY,
        )
        return
      }

      try {
        await sendVerificationEmailForUser(auth, publicUser.email)
      } catch {
        sendAdminError(
          res,
          502,
          ADMIN_USERS_ERROR_CODES.mailSendFailed,
          VERIFICATION_SEND_FAILED_BODY,
        )
        return
      }
      res.status(200).json({ ok: true })
    } catch (error) {
      sendAdminAuthError(error, res, next)
    }
  })

  return router
}
