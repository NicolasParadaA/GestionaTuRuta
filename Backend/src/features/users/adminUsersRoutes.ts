import { Router, type RequestHandler } from 'express'
import { z } from 'zod'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import {
  authenticatedUserId,
  isMailerConfigured,
  isUserDisabled,
  requestHeadersFromExpress,
  toPublicUser,
  type AuthInstance,
  type Mailer,
  type PublicUser,
} from '../auth/index.js'
import {
  ADMIN_USERS_ERROR_BODIES,
  ADMIN_USERS_ERROR_CODES,
  isDuplicateAuthError,
  sendAdminAuthError,
  sendAdminError,
} from './adminUsersErrors.js'
import { resetAdminUserPassword } from './adminUsersService.js'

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
      sendAdminError(
        res,
        403,
        ADMIN_USERS_ERROR_CODES.forbidden,
        ADMIN_USERS_ERROR_BODIES.forbidden,
      )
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
      sendAdminError(
        res,
        400,
        ADMIN_USERS_ERROR_CODES.invalidUserPayload,
        ADMIN_USERS_ERROR_BODIES.invalidUserPayload,
      )
      return
    }
    if (!isMailerConfigured(mailer)) {
      sendAdminError(
        res,
        503,
        ADMIN_USERS_ERROR_CODES.mailNotConfigured,
        ADMIN_USERS_ERROR_BODIES.mailNotConfigured,
      )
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
        sendAdminError(
          res,
          409,
          ADMIN_USERS_ERROR_CODES.emailTaken,
          ADMIN_USERS_ERROR_BODIES.emailTaken,
        )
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
        sendAdminError(
          res,
          502,
          ADMIN_USERS_ERROR_CODES.mailSendFailed,
          ADMIN_USERS_ERROR_BODIES.mailSendFailed,
        )
        return
      }
      res.status(201).json({ user: toAdminUser(created.user) })
    } catch (error) {
      if (isDuplicateAuthError(error)) {
        sendAdminError(
          res,
          409,
          ADMIN_USERS_ERROR_CODES.emailTaken,
          ADMIN_USERS_ERROR_BODIES.emailTaken,
        )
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
        ADMIN_USERS_ERROR_BODIES.selfDeactivationForbidden,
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
        ADMIN_USERS_ERROR_BODIES.invalidPasswordPayload,
      )
      return
    }

    const targetId = req.params.id
    try {
      const outcome = await resetAdminUserPassword(
        auth,
        database,
        targetId,
        parsed.data.password,
      )
      if (outcome === 'not_found') {
        sendAdminError(
          res,
          404,
          ADMIN_USERS_ERROR_CODES.userNotFound,
          ADMIN_USERS_ERROR_BODIES.userNotFound,
        )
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
          ADMIN_USERS_ERROR_BODIES.emailAlreadyVerified,
        )
        return
      }
      if (!isMailerConfigured(mailer)) {
        sendAdminError(
          res,
          503,
          ADMIN_USERS_ERROR_CODES.mailNotConfigured,
          ADMIN_USERS_ERROR_BODIES.mailNotConfigured,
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
          ADMIN_USERS_ERROR_BODIES.mailSendFailed,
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
