export const DEFAULT_AUTH_BASE_URL = 'http://localhost:5173'

const SESSION_SECRET_MIN_LENGTH = 32
const DEFAULT_SMTP_PORT = 587
const MIN_PORT = 1
const MAX_PORT = 65535

export interface SmtpEnv {
  host: string
  port: number
  secure: boolean
  user: string | null
  pass: string | null
  from: string
}

export interface AuthEnv {
  AUTH_SESSION_SECRET: string
  AUTH_BASE_URL: string
  SMTP: SmtpEnv | null
}

function readTrimmed(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value: unknown = (env as Record<string, unknown>)[name]
  return typeof value === 'string' ? value.trim() : undefined
}

function parseBooleanFlag(value: string): boolean | null {
  const normalized = value.toLowerCase()
  if (normalized === 'true' || normalized === '1') return true
  if (normalized === 'false' || normalized === '0') return false
  return null
}

function parseBaseUrl(rawValue: string | undefined, issues: string[]): string | undefined {
  if (rawValue === undefined || rawValue === '') {
    return DEFAULT_AUTH_BASE_URL
  }

  let parsed: URL
  try {
    parsed = new URL(rawValue)
  } catch {
    issues.push('AUTH_BASE_URL: must be a valid http or https URL')
    return undefined
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    issues.push('AUTH_BASE_URL: must be a valid http or https URL')
    return undefined
  }

  return rawValue.replace(/\/+$/u, '')
}

function parseSmtpEnv(env: NodeJS.ProcessEnv, issues: string[]): SmtpEnv | null {
  const host = readTrimmed(env, 'SMTP_HOST')
  const portValue = readTrimmed(env, 'SMTP_PORT')
  const secureValue = readTrimmed(env, 'SMTP_SECURE')
  const user = readTrimmed(env, 'SMTP_USER')
  const pass = readTrimmed(env, 'SMTP_PASS')
  const from = readTrimmed(env, 'SMTP_FROM')

  const hasAnyValue = [host, portValue, secureValue, user, pass, from].some(
    (value) => value !== undefined && value !== '',
  )
  if (!hasAnyValue) return null

  if (host === undefined || host === '') {
    issues.push('SMTP_HOST: is required when SMTP is configured')
  }
  if (from === undefined || from === '') {
    issues.push('SMTP_FROM: is required when SMTP is configured')
  }

  let port = DEFAULT_SMTP_PORT
  if (portValue !== undefined && portValue !== '') {
    if (!/^\d+$/u.test(portValue)) {
      issues.push(`SMTP_PORT: must be an integer between ${MIN_PORT} and ${MAX_PORT}`)
    } else {
      const parsedPort = Number(portValue)
      if (!Number.isInteger(parsedPort) || parsedPort < MIN_PORT || parsedPort > MAX_PORT) {
        issues.push(`SMTP_PORT: must be an integer between ${MIN_PORT} and ${MAX_PORT}`)
      } else {
        port = parsedPort
      }
    }
  }

  let secure = false
  if (secureValue !== undefined && secureValue !== '') {
    const parsedSecure = parseBooleanFlag(secureValue)
    if (parsedSecure === null) {
      issues.push('SMTP_SECURE: must be true or false')
    } else {
      secure = parsedSecure
    }
  }

  const hasUser = user !== undefined && user !== ''
  const hasPass = pass !== undefined && pass !== ''
  if (hasUser !== hasPass) {
    issues.push('SMTP_USER and SMTP_PASS: must be provided together')
  }

  if (
    host === undefined ||
    host === '' ||
    from === undefined ||
    from === ''
  ) {
    return null
  }

  return {
    host,
    port,
    secure,
    user: hasUser ? (user as string) : null,
    pass: hasPass ? (pass as string) : null,
    from,
  }
}

/**
 * Validates the Better Auth and optional SMTP environment without printing secret
 * values. Legacy AUTH_USERNAME/AUTH_PASSWORD_HASH variables are not required.
 */
export function parseAuthEnv(env: NodeJS.ProcessEnv): AuthEnv {
  const issues: string[] = []

  let sessionSecret: string | undefined
  const rawSessionSecret = readTrimmed(env, 'AUTH_SESSION_SECRET')
  if (rawSessionSecret === undefined || rawSessionSecret === '') {
    issues.push('AUTH_SESSION_SECRET: is required')
  } else if (rawSessionSecret.length < SESSION_SECRET_MIN_LENGTH) {
    issues.push(
      `AUTH_SESSION_SECRET: must be at least ${SESSION_SECRET_MIN_LENGTH} characters`,
    )
  } else {
    sessionSecret = rawSessionSecret
  }

  const baseUrl = parseBaseUrl(readTrimmed(env, 'AUTH_BASE_URL'), issues)
  const smtp = parseSmtpEnv(env, issues)

  if (issues.length > 0 || sessionSecret === undefined || baseUrl === undefined) {
    throw new Error(`Invalid auth environment: ${issues.join('; ')}`)
  }

  return {
    AUTH_SESSION_SECRET: sessionSecret,
    AUTH_BASE_URL: baseUrl,
    SMTP: smtp,
  }
}
