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
    res.status(404).json(USER_NOT_FOUND_BODY)
    return
  }
  if (authError.statusCode === 403) {
    res.status(403).json(FORBIDDEN_BODY)
    return
  }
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
      res.status(403).json(FORBIDDEN_BODY)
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
      res.status(400).json(INVALID_USER_PAYLOAD_BODY)
      return
    }
    if (!isMailerConfigured(mailer)) {
      res.status(503).json(EMAIL_NOT_CONFIGURED_BODY)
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
        res.status(409).json(DUPLICATE_EMAIL_BODY)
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
        res.status(502).json(VERIFICATION_SEND_FAILED_BODY)
        return
      }
      res.status(201).json({ user: toAdminUser(created.user) })
    } catch (error) {
      if (isDuplicateAuthError(error)) {
        res.status(409).json(DUPLICATE_EMAIL_BODY)
        return
      }
      sendAdminAuthError(error, res, next)
    }
  })

  router.post('/:id/deactivate', async (req, res, next) => {
    const targetId = req.params.id
    if (targetId === authenticatedUserId(res)) {
      res.status(400).json(CANNOT_DEACTIVATE_SELF_BODY)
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
      res.status(400).json(INVALID_PASSWORD_PAYLOAD_BODY)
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
        res.status(404).json(USER_NOT_FOUND_BODY)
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
        res.status(400).json(EMAIL_ALREADY_VERIFIED_BODY)
        return
      }
      if (!isMailerConfigured(mailer)) {
        res.status(503).json(EMAIL_NOT_CONFIGURED_BODY)
        return
      }

      try {
        await sendVerificationEmailForUser(auth, publicUser.email)
      } catch {
        res.status(502).json(VERIFICATION_SEND_FAILED_BODY)
        return
      }
      res.status(200).json({ ok: true })
    } catch (error) {
      sendAdminAuthError(error, res, next)
    }
  })

  return router
}
