import { createHmac, timingSafeEqual } from 'node:crypto'

export const SESSION_COOKIE_NAME = 'gestion_rutas_session'
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60
const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000
const TOKEN_PART_PATTERN = /^[A-Za-z0-9_-]+$/

export interface SessionPayload {
  username: string
  expiresAt: number
}

export interface SessionCookieOptions {
  secure: boolean
}

function signPayload(payloadPart: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(payloadPart).digest()
}

/** Crea un token stateless `payload.signature` firmado con HMAC-SHA256. */
export function createSessionToken(
  username: string,
  secret: string,
  nowMs: number = Date.now(),
): string {
  const expiresAt = nowMs + SESSION_TTL_MS
  const payloadPart = Buffer.from(
    JSON.stringify({ sub: username, exp: Math.floor(expiresAt / 1000) }),
    'utf8',
  ).toString('base64url')
  const signature = signPayload(payloadPart, secret).toString('base64url')
  return `${payloadPart}.${signature}`
}

/** Verifica firma, expiración y usuario esperado; devuelve null si algo no coincide. */
export function verifySessionToken(
  token: string,
  secret: string,
  expectedUsername: string,
  nowMs: number = Date.now(),
): SessionPayload | null {
  const parts = token.split('.')
  if (parts.length !== 2) return null
  const payloadPart = parts[0]
  const signaturePart = parts[1]
  if (
    payloadPart === undefined ||
    signaturePart === undefined ||
    !TOKEN_PART_PATTERN.test(payloadPart) ||
    !TOKEN_PART_PATTERN.test(signaturePart)
  ) {
    return null
  }

  const providedSignature = Buffer.from(signaturePart, 'base64url')
  const expectedSignature = signPayload(payloadPart, secret)
  if (
    providedSignature.length !== expectedSignature.length ||
    providedSignature.toString('base64url') !== signaturePart ||
    !timingSafeEqual(providedSignature, expectedSignature)
  ) {
    return null
  }

  let payload: unknown
  try {
    payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'))
  } catch {
    return null
  }
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return null
  }

  const record = payload as Record<string, unknown>
  const subject = record['sub']
  const expiration = record['exp']
  if (
    typeof subject !== 'string' ||
    subject !== expectedUsername ||
    typeof expiration !== 'number' ||
    !Number.isInteger(expiration)
  ) {
    return null
  }

  const nowSeconds = Math.floor(nowMs / 1000)
  if (expiration <= nowSeconds) return null

  return { username: subject, expiresAt: expiration * 1000 }
}

/** Lee la cookie de sesión desde la cabecera Cookie sin dependencias externas. */
export function readSessionCookie(cookieHeader: string | undefined): string | null {
  if (cookieHeader === undefined) return null

  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=')
    if (separator === -1) continue
    const name = part.slice(0, separator).trim()
    if (name !== SESSION_COOKIE_NAME) continue
    const value = part.slice(separator + 1).trim()
    return value === '' ? null : value
  }

  return null
}

export function serializeSessionCookie(
  token: string,
  options: SessionCookieOptions,
): string {
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toUTCString()
  const secure = options.secure ? '; Secure' : ''
  return `${SESSION_COOKIE_NAME}=${token}; Max-Age=${SESSION_TTL_SECONDS}; Expires=${expiresAt}; Path=/; HttpOnly; SameSite=Lax${secure}`
}

export function serializeClearedSessionCookie(options: SessionCookieOptions): string {
  const secure = options.secure ? '; Secure' : ''
  return `${SESSION_COOKIE_NAME}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/; HttpOnly; SameSite=Lax${secure}`
}
