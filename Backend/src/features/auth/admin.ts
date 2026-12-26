import { z } from 'zod'
import { toPublicUser, type PublicUser } from './middleware.js'
import type { AuthInstance } from './server.js'

export interface CreateAdminInput {
  name: string
  email: string
  password: string
}

export class AdminBootstrapError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AdminBootstrapError'
  }
}

const adminInputSchema = z.object({
  name: z.string().trim().min(1, 'name is required').max(100),
  email: z.string().trim().email('email must be valid'),
  password: z.string().min(8, 'password must be at least 8 characters').max(128),
})

function readErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const record = error as Record<string, unknown>
  const body =
    typeof record['body'] === 'object' && record['body'] !== null
      ? (record['body'] as Record<string, unknown>)
      : undefined
  if (typeof body?.['code'] === 'string') return body['code']
  return typeof record['code'] === 'string' ? record['code'] : undefined
}

/**
 * Creates the first administrator without exposing a public signup route or
 * requiring an authenticated admin session. Uses Better Auth's internal adapter
 * directly, marking the account verified and storing a hashed credential.
 */
export async function createAdminUser(
  auth: AuthInstance,
  input: CreateAdminInput,
): Promise<PublicUser> {
  const parsed = adminInputSchema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const field = issue?.path.join('.') || 'input'
    throw new AdminBootstrapError(`Invalid admin input: ${field}: ${issue?.message ?? 'invalid'}`)
  }

  const email = parsed.data.email.toLowerCase()

  try {
    const context = await auth.$context
    const existing = await context.internalAdapter.findUserByEmail(email)
    if (existing !== null) {
      throw new AdminBootstrapError('An account with this email already exists')
    }

    const hashedPassword = await context.password.hash(parsed.data.password)
    const created = await context.internalAdapter.createUser(
      {
        name: parsed.data.name,
        email,
        emailVerified: true,
        role: 'admin',
      },
      { method: 'admin' },
    )
    if (created === null || created === undefined) {
      throw new AdminBootstrapError('Could not create admin account')
    }

    try {
      await context.internalAdapter.linkAccount({
        accountId: created.id,
        providerId: 'credential',
        password: hashedPassword,
        userId: created.id,
      })
    } catch (error) {
      await context.internalAdapter.deleteUser(created.id).catch(() => undefined)
      throw error
    }

    return toPublicUser(created)
  } catch (error) {
    if (error instanceof AdminBootstrapError) throw error
    const code = readErrorCode(error)
    if (
      code === 'USER_ALREADY_EXISTS' ||
      code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL'
    ) {
      throw new AdminBootstrapError('An account with this email already exists')
    }
    throw new AdminBootstrapError(
      `Could not create admin account${code === undefined ? '' : ` (${code})`}`,
    )
  }
}
