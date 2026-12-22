import { parsePasswordHash } from './password.js'

export interface AuthEnv {
  AUTH_USERNAME: string
  AUTH_PASSWORD_HASH: string
  AUTH_SESSION_SECRET: string
}

const USERNAME_MAX_LENGTH = 100
const SESSION_SECRET_MIN_LENGTH = 32
const PASSWORD_HASH_ERROR =
  'AUTH_PASSWORD_HASH: must use the format scrypt$<salt_base64url>$<hash_base64url> with scrypt N=16384, r=8, p=1 and a 64-byte key'

/** Valida el entorno de autenticación sin imprimir valores de secretos ni hashes. */
export function parseAuthEnv(env: NodeJS.ProcessEnv): AuthEnv {
  const issues: string[] = []

  let username: string | undefined
  const rawUsername = env.AUTH_USERNAME
  if (typeof rawUsername !== 'string' || rawUsername.trim() === '') {
    issues.push('AUTH_USERNAME: must be a non-empty string')
  } else {
    const trimmed = rawUsername.trim()
    if (trimmed.length > USERNAME_MAX_LENGTH) {
      issues.push(
        `AUTH_USERNAME: must be at most ${USERNAME_MAX_LENGTH} characters`,
      )
    } else {
      username = trimmed
    }
  }

  let passwordHash: string | undefined
  const rawPasswordHash = env.AUTH_PASSWORD_HASH
  if (typeof rawPasswordHash !== 'string' || rawPasswordHash.trim() === '') {
    issues.push('AUTH_PASSWORD_HASH: is required')
  } else {
    const trimmed = rawPasswordHash.trim()
    try {
      parsePasswordHash(trimmed)
      passwordHash = trimmed
    } catch {
      issues.push(PASSWORD_HASH_ERROR)
    }
  }

  let sessionSecret: string | undefined
  const rawSessionSecret = env.AUTH_SESSION_SECRET
  if (typeof rawSessionSecret !== 'string' || rawSessionSecret.trim() === '') {
    issues.push('AUTH_SESSION_SECRET: is required')
  } else {
    const trimmed = rawSessionSecret.trim()
    if (trimmed.length < SESSION_SECRET_MIN_LENGTH) {
      issues.push(
        `AUTH_SESSION_SECRET: must be at least ${SESSION_SECRET_MIN_LENGTH} characters`,
      )
    } else {
      sessionSecret = trimmed
    }
  }

  if (
    issues.length > 0 ||
    username === undefined ||
    passwordHash === undefined ||
    sessionSecret === undefined
  ) {
    throw new Error(`Invalid auth environment: ${issues.join('; ')}`)
  }

  return {
    AUTH_USERNAME: username,
    AUTH_PASSWORD_HASH: passwordHash,
    AUTH_SESSION_SECRET: sessionSecret,
  }
}
