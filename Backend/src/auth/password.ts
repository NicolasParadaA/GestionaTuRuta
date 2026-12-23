import {
  createHash,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from 'node:crypto'

export const SCRYPT_PARAMS = {
  N: 16384,
  r: 8,
  p: 1,
  keylen: 64,
} as const

const SCRYPT_MAXMEM = 64 * 1024 * 1024
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/
export const PASSWORD_HASH_FORMAT_ERROR =
  'AUTH_PASSWORD_HASH: must use the format scrypt$<salt_base64url>$<hash_base64url> with scrypt N=16384, r=8, p=1 and a 64-byte key'

export interface ParsedPasswordHash {
  salt: Buffer
  hash: Buffer
}

function decodeBase64Url(value: string): Buffer | null {
  if (value === '' || !BASE64URL_PATTERN.test(value) || value.length % 4 === 1) {
    return null
  }
  const decoded = Buffer.from(value, 'base64url')
  if (decoded.length === 0 || decoded.toString('base64url') !== value) return null
  return decoded
}

/** Valida el formato esperado de `AUTH_PASSWORD_HASH` sin exponer su contenido. */
export function parsePasswordHash(encoded: string): ParsedPasswordHash {
  const parts = encoded.split('$')
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    throw new Error(PASSWORD_HASH_FORMAT_ERROR)
  }
  const saltPart = parts[1]
  const hashPart = parts[2]
  if (saltPart === undefined || hashPart === undefined) {
    throw new Error(PASSWORD_HASH_FORMAT_ERROR)
  }

  const salt = decodeBase64Url(saltPart)
  const hash = decodeBase64Url(hashPart)
  if (salt === null || hash === null || hash.length !== SCRYPT_PARAMS.keylen) {
    throw new Error(PASSWORD_HASH_FORMAT_ERROR)
  }

  return { salt, hash }
}

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      SCRYPT_PARAMS.keylen,
      {
        N: SCRYPT_PARAMS.N,
        r: SCRYPT_PARAMS.r,
        p: SCRYPT_PARAMS.p,
        maxmem: SCRYPT_MAXMEM,
      },
      (error, derivedKey) => {
        if (error !== null) {
          reject(error)
        } else {
          resolve(derivedKey)
        }
      },
    )
  })
}

/** Genera un hash `scrypt$<salt_base64url>$<hash_base64url>` compatible con el login. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const derivedKey = await deriveKey(password, salt)
  return `scrypt$${salt.toString('base64url')}$${derivedKey.toString('base64url')}`
}

/** Verifica una contraseña con scrypt y comparación de tiempo constante. */
export async function verifyPassword(
  password: string,
  encodedHash: string,
): Promise<boolean> {
  let parsed: ParsedPasswordHash
  try {
    parsed = parsePasswordHash(encodedHash)
  } catch {
    return false
  }

  const derivedKey = await deriveKey(password, parsed.salt)
  if (derivedKey.length !== parsed.hash.length) return false
  return timingSafeEqual(derivedKey, parsed.hash)
}

/** Compara dos textos en tiempo constante usando sus digests SHA-256. */
export function safeCompareStrings(left: string, right: string): boolean {
  const leftDigest = createHash('sha256').update(left, 'utf8').digest()
  const rightDigest = createHash('sha256').update(right, 'utf8').digest()
  return timingSafeEqual(leftDigest, rightDigest)
}
