import {
  Router,
  type ErrorRequestHandler,
  type Request,
  type RequestHandler,
  type Response,
} from 'express'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { sql } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { MailConfigError, isMailerConfigured, type Mailer } from './mailer.js'
import type { AuthInstance } from './server.js'
import {
  forwardAuthCookies,
  requestHeadersFromExpress,
} from './session.js'

export interface PublicUser {
  id: string
  name: string
  email: string
  role: string
  emailVerified: boolean
}

export const INVALID_CREDENTIALS_PAYLOAD_BODY = {
  error: { message: 'Invalid credentials payload' },
}

const INVALID_CREDENTIALS_BODY = {
  error: { message: 'Invalid credentials' },
}

const NOT_AUTHENTICATED_BODY = {
  error: { message: 'Not authenticated' },
}

const EMAIL_NOT_VERIFIED_BODY = {
  error: { message: 'Email not verified' },
}

const USER_DISABLED_BODY = {
  error: { message: 'User is disabled' },
}

const INVALID_EMAIL_PAYLOAD_BODY = {
  error: { message: 'Invalid email payload' },
}

const INVALID_RESET_PAYLOAD_BODY = {
  error: { message: 'Invalid reset payload' },
}

const INVALID_RESET_TOKEN_BODY = {
  error: { message: 'Invalid or expired reset token' },
}

const INVALID_PASSWORD_BODY = {
  error: { message: 'Password must be between 8 and 128 characters' },
}

const INVALID_VERIFICATION_TOKEN_BODY = {
  error: { message: 'Invalid or expired verification token' },
}

const EMAIL_NOT_CONFIGURED_BODY = {
  error: { message: 'Email service is not configured' },
}

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(128),
})

const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
})

const resetPasswordShapeSchema = z.object({
  token: z.string(),
  password: z.string(),
})

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : null
}

export function toPublicUser(user: unknown): PublicUser {
  const record = asRecord(user) ?? {}
  const id = typeof record['id'] === 'string' ? record['id'] : ''
  const name = typeof record['name'] === 'string' ? record['name'] : ''
  const email = typeof record['email'] === 'string' ? record['email'] : ''
  const rawRole = record['role']
  const role =
    typeof rawRole === 'string' && rawRole.trim() !== '' ? rawRole : 'user'
  const emailVerified = record['emailVerified'] === true
  return { id, name, email, role, emailVerified }
}

/** Returns the authenticated user id stored by `createRequireAuth` on protected routes. */
export function authenticatedUserId(res: Response): string {
  const authUser = res.locals['authUser'] as PublicUser | undefined
  const id = authUser?.id
  if (typeof id !== 'string' || id === '') {
    throw new Error('Authenticated user id is missing from response locals')
  }
  return id
}

export function isUserDisabled(user: unknown, nowMs: number = Date.now()): boolean {
  const record = asRecord(user)
  if (record === null || record['banned'] !== true) return false
  const banExpires = record['banExpires']
  if (banExpires instanceof Date && banExpires.getTime() <= nowMs) return false
  if (typeof banExpires === 'string') {
    const parsed = Date.parse(banExpires)
    if (!Number.isNaN(parsed) && parsed <= nowMs) return false
  }
  return true
}

export interface AuthErrorShape {
  statusCode?: number
  code?: string
  message?: string
}

export function readAuthError(error: unknown): AuthErrorShape {
  const record = asRecord(error)
  if (record === null) return {}
  const body = asRecord(record['body'])
  const statusCode =
    typeof record['statusCode'] === 'number'
      ? record['statusCode']
      : typeof record['status'] === 'number'
        ? record['status']
        : undefined
  const code =
    typeof body?.['code'] === 'string'
      ? body['code']
      : typeof record['code'] === 'string'
        ? record['code']
        : undefined
  const message =
    typeof body?.['message'] === 'string'
      ? body['message']
      : typeof record['message'] === 'string'
        ? record['message']
        : undefined
  return {
    ...(statusCode === undefined ? {} : { statusCode }),
    ...(code === undefined ? {} : { code }),
    ...(message === undefined ? {} : { message }),
  }
}

function isMailConfigError(error: unknown): boolean {
  if (error instanceof MailConfigError) return true
  const record = asRecord(error)
  return record !== null && record['name'] === 'MailConfigError'
}

interface AuthSessionResult {
  user: unknown
}

async function resolveActiveSession(
  auth: AuthInstance,
  req: Request,
  res: Response,
): Promise<AuthSessionResult | null> {
  const result = await auth.api.getSession({
    headers: requestHeadersFromExpress(req),
    returnHeaders: true,
  })
  forwardAuthCookies(res, result.headers)
  const session = result.response
  if (session === null || session === undefined) return null
  const candidate = session as unknown as AuthSessionResult
  if (isUserDisabled(candidate.user)) return null
  return candidate
}

/** Middleware que exige una sesión de base de datos válida para rutas protegidas. */
export function createRequireAuth(auth: AuthInstance): RequestHandler {
  return (req, res, next) => {
    void resolveActiveSession(auth, req, res).then(
      (session) => {
        if (session === null) {
          res.status(401).json(NOT_AUTHENTICATED_BODY)
          return
        }
        const user = toPublicUser(session.user)
        res.locals['authUser'] = user
        res.locals['user'] = user
        next()
      },
      (error: unknown) => {
        next(error)
      },
    )
  }
}

function isMalformedJsonBody(error: unknown): boolean {
  return (
    error instanceof SyntaxError &&
    (error as SyntaxError & { type?: unknown }).type === 'entity.parse.failed'
  )
}

/**
 * Error handler mounted together with the auth router. Only malformed JSON sent to
 * this router's login route gets the credentials-payload contract; every other error
 * continues to the application-wide handler.
 */
export function createAuthErrorHandler(): ErrorRequestHandler {
  return (error, req, res, next) => {
    if (req.path === '/login' && isMalformedJsonBody(error)) {
      res.status(400).json(INVALID_CREDENTIALS_PAYLOAD_BODY)
      return
    }
    next(error)
  }
}

async function readCredentialPasswordHash(
  database: PostgresJsDatabase,
  email: string,
): Promise<string | null> {
  const rows = (await database.execute(sql`
    select a.password
    from auth_users u
    join auth_accounts a
      on a.user_id = u.id
     and a.provider_id = 'credential'
     and a.account_id = u.id
    where u.email = ${email.toLowerCase()}
    limit 1
  `)) as unknown as Array<{ password?: unknown }>
  const password = rows[0]?.password
  return typeof password === 'string' ? password : null
}

/** Router and its route-owned error handler, mounted together under one auth path. */
export function createAuthMiddleware(
  auth: AuthInstance,
  mailer: Mailer,
  database: PostgresJsDatabase,
): [Router, ErrorRequestHandler] {
  return [createAuthRouter(auth, mailer, database), createAuthErrorHandler()]
}

/** Public `/auth` facade backed by programmatic Better Auth API calls. */
export function createAuthRouter(
  auth: AuthInstance,
  mailer: Mailer,
  database: PostgresJsDatabase,
): Router {
  const router = Router()

  router.post('/login', async (req, res, next) => {
    const parsed = loginSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json(INVALID_CREDENTIALS_PAYLOAD_BODY)
      return
    }

    try {
      const passwordSnapshot = await readCredentialPasswordHash(database, parsed.data.email)
      const result = await auth.api.signInEmail({
        body: {
          email: parsed.data.email,
          password: parsed.data.password,
        },
        headers: requestHeadersFromExpress(req),
        returnHeaders: true,
      })
      const responseRecord = asRecord(result.response)
      const rawToken = responseRecord?.['token']
      const token = typeof rawToken === 'string' && rawToken !== '' ? rawToken : null
      const user = toPublicUser(responseRecord?.['user'])
      const revoked = await database.transaction(async (tx) => {
        const locked = (await tx.execute(sql`
          select id from auth_users where id = ${user.id} for update
        `)) as unknown as Array<{ id: string }>
        if (locked.length === 0) {
          if (token !== null) {
            await tx.execute(sql`delete from auth_sessions where token = ${token}`)
          }
          return true
        }
        const currentRows = (await tx.execute(sql`
          select password from auth_accounts
          where user_id = ${user.id}
            and provider_id = 'credential'
            and account_id = ${user.id}
          limit 1
        `)) as unknown as Array<{ password?: unknown }>
        const currentPassword =
          typeof currentRows[0]?.password === 'string' ? currentRows[0].password : null
        if (
          passwordSnapshot !== null &&
          currentPassword !== null &&
          currentPassword === passwordSnapshot
        ) {
          return false
        }
        if (token !== null) {
          await tx.execute(sql`
            delete from auth_sessions
            where token = ${token} and user_id = ${user.id}
          `)
        }
        return true
      })
      if (revoked) {
        res.status(401).json(INVALID_CREDENTIALS_BODY)
        return
      }
      forwardAuthCookies(res, result.headers)
      res.status(200).json({ user })
    } catch (error) {
      const authError = readAuthError(error)
      if (
        authError.code === 'EMAIL_NOT_VERIFIED' ||
        authError.message === 'Email not verified'
      ) {
        res.status(403).json(EMAIL_NOT_VERIFIED_BODY)
        return
      }
      if (
        authError.code === 'BANNED_USER' ||
        authError.message?.includes('banned') === true
      ) {
        res.status(403).json(USER_DISABLED_BODY)
        return
      }
      if (
        authError.statusCode === 401 ||
        authError.statusCode === 400 ||
        authError.code === 'INVALID_EMAIL_OR_PASSWORD' ||
        authError.code === 'INVALID_EMAIL' ||
        authError.message === 'Invalid email or password'
      ) {
        res.status(401).json(INVALID_CREDENTIALS_BODY)
        return
      }
      next(error)
    }
  })

  router.get('/me', async (req, res, next) => {
    try {
      const session = await resolveActiveSession(auth, req, res)
      if (session === null) {
        res.status(401).json(NOT_AUTHENTICATED_BODY)
        return
      }
      res.status(200).json({ user: toPublicUser(session.user) })
    } catch (error) {
      next(error)
    }
  })

  router.post('/logout', async (req, res, next) => {
    try {
      const result = await auth.api.signOut({
        headers: requestHeadersFromExpress(req),
        returnHeaders: true,
      })
      forwardAuthCookies(res, result.headers)
      res.status(200).json({ ok: true })
    } catch (error) {
      next(error)
    }
  })

  router.post('/forgot-password', async (req, res, next) => {
    const parsed = forgotPasswordSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json(INVALID_EMAIL_PAYLOAD_BODY)
      return
    }
    if (!isMailerConfigured(mailer)) {
      res.status(503).json(EMAIL_NOT_CONFIGURED_BODY)
      return
    }

    try {
      await auth.api.requestPasswordReset({
        body: { email: parsed.data.email },
        headers: requestHeadersFromExpress(req),
      })
      res.status(200).json({ ok: true })
    } catch (error) {
      if (isMailConfigError(error)) {
        res.status(503).json(EMAIL_NOT_CONFIGURED_BODY)
        return
      }
      const authError = readAuthError(error)
      if (authError.statusCode === 400) {
        res.status(400).json(INVALID_EMAIL_PAYLOAD_BODY)
        return
      }
      next(error)
    }
  })

  router.post('/reset-password', async (req, res, next) => {
    const parsed = resetPasswordShapeSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json(INVALID_RESET_PAYLOAD_BODY)
      return
    }
    const { password } = parsed.data
    const token = parsed.data.token.trim()
    if (password.length < 8 || password.length > 128) {
      res.status(400).json(INVALID_PASSWORD_BODY)
      return
    }
    if (token === '') {
      res.status(400).json(INVALID_RESET_TOKEN_BODY)
      return
    }

    try {
      const context = await auth.$context
      const hashedPassword = await context.password.hash(password)
      const identifier = `reset-password:${token}`
      const outcome = await database.transaction(async (tx) => {
        const verificationRows = (await tx.execute(sql`
          select value, (expires_at > now()) as valid
          from auth_verifications
          where identifier = ${identifier}
          order by created_at desc
          limit 1
          for update
        `)) as unknown as Array<{ value?: unknown; valid?: unknown }>
        const verification = verificationRows[0]
        if (
          verification === undefined ||
          verification.valid !== true ||
          typeof verification.value !== 'string' ||
          verification.value === ''
        ) {
          return 'invalid' as const
        }

        const userId = verification.value
        const lockedUsers = (await tx.execute(sql`
          select id from auth_users where id = ${userId} for update
        `)) as unknown as Array<{ id: string }>
        if (lockedUsers.length === 0) return 'invalid' as const

        await tx.execute(sql`
          delete from auth_verifications where identifier = ${identifier}
        `)
        await tx.execute(sql`
          delete from auth_sessions where user_id = ${userId}
        `)
        const updatedAccounts = (await tx.execute(sql`
          update auth_accounts
          set password = ${hashedPassword}, updated_at = now()
          where user_id = ${userId}
            and provider_id = 'credential'
            and account_id = ${userId}
          returning id
        `)) as unknown as Array<{ id: string }>
        if (updatedAccounts.length === 0) {
          await tx.execute(sql`
            insert into auth_accounts (
              id, account_id, provider_id, user_id, password, created_at, updated_at
            )
            values (
              ${randomUUID()}, ${userId}, 'credential', ${userId},
              ${hashedPassword}, now(), now()
            )
          `)
        }
        return 'ok' as const
      })
      if (outcome === 'invalid') {
        res.status(400).json(INVALID_RESET_TOKEN_BODY)
        return
      }
      res.status(200).json({ ok: true })
    } catch (error) {
      const authError = readAuthError(error)
      if (
        authError.code === 'PASSWORD_TOO_SHORT' ||
        authError.code === 'PASSWORD_TOO_LONG'
      ) {
        res.status(400).json(INVALID_PASSWORD_BODY)
        return
      }
      if (
        authError.statusCode === 400 ||
        authError.code === 'INVALID_TOKEN' ||
        authError.code === 'TOKEN_EXPIRED' ||
        authError.code === 'USER_NOT_FOUND'
      ) {
        res.status(400).json(INVALID_RESET_TOKEN_BODY)
        return
      }
      next(error)
    }
  })

  router.post('/verify-email', async (req, res, next) => {
    const body = asRecord(req.body)
    const rawToken = body?.['token']
    const token = typeof rawToken === 'string' ? rawToken.trim() : ''
    if (token === '') {
      res.status(400).json(INVALID_VERIFICATION_TOKEN_BODY)
      return
    }

    try {
      const result = await auth.api.verifyEmail({
        query: { token },
        headers: requestHeadersFromExpress(req),
        returnHeaders: true,
      })
      forwardAuthCookies(res, result.headers)
      res.status(200).json({ ok: true })
    } catch (error) {
      const authError = readAuthError(error)
      if (
        authError.statusCode === 400 ||
        authError.statusCode === 401 ||
        authError.statusCode === 404 ||
        authError.code === 'INVALID_TOKEN' ||
        authError.code === 'TOKEN_EXPIRED' ||
        authError.code === 'USER_NOT_FOUND'
      ) {
        res.status(400).json(INVALID_VERIFICATION_TOKEN_BODY)
        return
      }
      next(error)
    }
  })

  return router
}
