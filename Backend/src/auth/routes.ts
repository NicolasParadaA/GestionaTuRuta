import {
  Router,
  type ErrorRequestHandler,
  type Request,
  type RequestHandler,
} from 'express'
import { z } from 'zod'
import type { AuthEnv } from './config.js'
import { safeCompareStrings, verifyPassword } from './password.js'
import {
  createSessionToken,
  readSessionCookie,
  serializeClearedSessionCookie,
  serializeSessionCookie,
  verifySessionToken,
  type SessionPayload,
} from './session.js'

const credentialsSchema = z.object({
  username: z.string(),
  password: z.string(),
})

export const INVALID_CREDENTIALS_PAYLOAD_BODY = {
  error: { message: 'Invalid credentials payload' },
}

const INVALID_CREDENTIALS_BODY = {
  error: { message: 'Invalid credentials' },
}

const NOT_AUTHENTICATED_BODY = {
  error: { message: 'Not authenticated' },
}

function resolveSession(req: Request, auth: AuthEnv): SessionPayload | null {
  const token = readSessionCookie(req.headers.cookie)
  if (token === null) return null
  return verifySessionToken(token, auth.AUTH_SESSION_SECRET, auth.AUTH_USERNAME)
}

/** Middleware que exige una cookie de sesión válida para las rutas protegidas. */
export function createRequireSession(auth: AuthEnv): RequestHandler {
  return (req, res, next) => {
    if (resolveSession(req, auth) === null) {
      res.status(401).json(NOT_AUTHENTICATED_BODY)
      return
    }
    next()
  }
}

export interface AuthRouterOptions {
  secureCookies: boolean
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

/** Router and its route-owned error handler, mounted together under one auth path. */
export function createAuthMiddleware(
  auth: AuthEnv,
  options: AuthRouterOptions,
): [Router, ErrorRequestHandler] {
  return [createAuthRouter(auth, options), createAuthErrorHandler()]
}

/** Router público de `/auth`: login, sesión actual y logout. */
export function createAuthRouter(auth: AuthEnv, options: AuthRouterOptions): Router {
  const router = Router()

  router.post('/login', async (req, res) => {
    const parsed = credentialsSchema.safeParse(req.body)
    if (!parsed.success) {
      res.status(400).json(INVALID_CREDENTIALS_PAYLOAD_BODY)
      return
    }

    // Se ejecuta scrypt siempre, aun con usuario desconocido, para no distinguir casos.
    const passwordMatches = await verifyPassword(
      parsed.data.password,
      auth.AUTH_PASSWORD_HASH,
    )
    const usernameMatches = safeCompareStrings(
      parsed.data.username,
      auth.AUTH_USERNAME,
    )

    if (!passwordMatches || !usernameMatches) {
      res.status(401).json(INVALID_CREDENTIALS_BODY)
      return
    }

    const token = createSessionToken(auth.AUTH_USERNAME, auth.AUTH_SESSION_SECRET)
    res.setHeader(
      'Set-Cookie',
      serializeSessionCookie(token, { secure: options.secureCookies }),
    )
    res.status(200).json({ user: { username: auth.AUTH_USERNAME } })
  })

  router.get('/me', (req, res) => {
    const session = resolveSession(req, auth)
    if (session === null) {
      res.status(401).json(NOT_AUTHENTICATED_BODY)
      return
    }
    res.status(200).json({ user: { username: session.username } })
  })

  router.post('/logout', (_req, res) => {
    res.setHeader(
      'Set-Cookie',
      serializeClearedSessionCookie({ secure: options.secureCookies }),
    )
    res.status(200).json({ ok: true })
  })

  return router
}
