import type { ErrorRequestHandler, Request, RequestHandler, Response } from 'express'
import { MailConfigError } from './mailer.js'
import type { AuthInstance } from './server.js'
import { forwardAuthCookies, requestHeadersFromExpress } from './session.js'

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

export const NOT_AUTHENTICATED_BODY = {
  error: { message: 'Not authenticated' },
}

export function asRecord(value: unknown): Record<string, unknown> | null {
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

export function isMailConfigError(error: unknown): boolean {
  if (error instanceof MailConfigError) return true
  const record = asRecord(error)
  return record !== null && record['name'] === 'MailConfigError'
}

export interface AuthSessionResult {
  user: unknown
}

export async function resolveActiveSession(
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
