import {
  Router,
  type ErrorRequestHandler,
} from 'express'
import { z } from 'zod'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { isMailerConfigured, type Mailer } from './mailer.js'
import type { AuthInstance } from './server.js'
import {
  forwardAuthCookies,
  requestHeadersFromExpress,
} from './session.js'
import {
  INVALID_CREDENTIALS_PAYLOAD_BODY,
  asRecord,
  createAuthErrorHandler,
  isMailConfigError,
  readAuthError,
  resolveActiveSession,
  toPublicUser,
} from './middleware.js'
import { resetPasswordWithToken, signInWithPassword } from './service.js'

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
      const result = await signInWithPassword(
        auth,
        database,
        parsed.data,
        requestHeadersFromExpress(req),
      )
      if (result.revoked) {
        res.status(401).json(INVALID_CREDENTIALS_BODY)
        return
      }
      forwardAuthCookies(res, result.headers)
      res.status(200).json({ user: result.user })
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
      const outcome = await resetPasswordWithToken(auth, database, token, password)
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
