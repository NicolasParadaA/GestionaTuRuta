/**
 * Password hashing is owned by Better Auth's default scrypt implementation.
 * This module re-exports its helpers so scripts and tests share the same
 * hashing format as the auth instance.
 */
export { hashPassword, verifyPassword } from 'better-auth/crypto'
