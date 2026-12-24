import { z } from 'zod'
import { toPublicUser, type PublicUser } from './routes.js'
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
 * Creates the first administrator without exposing a public signup route.
 * Uses the admin plugin's programmatic API and marks the account verified so it
 * can sign in immediately. Inputs are validated and never logged.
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

  try {
    const result = await auth.api.createUser({
      body: {
        name: parsed.data.name,
        email: parsed.data.email.toLowerCase(),
        password: parsed.data.password,
        role: 'admin',
        data: { emailVerified: true },
      },
    })

    let user: unknown = result.user
    if (toPublicUser(user).emailVerified !== true) {
      const context = await auth.$context
      const updated = await context.internalAdapter.updateUser(
        toPublicUser(user).id,
        { emailVerified: true },
      )
      if (updated !== null && updated !== undefined) user = updated
    }

    return toPublicUser(user)
  } catch (error) {
    const code = readErrorCode(error)
    if (
      code === 'USER_ALREADY_EXISTS' ||
      code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL'
    ) {
      throw new AdminBootstrapError('An account with this email already exists')
    }
    if (error instanceof AdminBootstrapError) throw error
    throw new AdminBootstrapError(
      `Could not create admin account${code === undefined ? '' : ` (${code})`}`,
    )
  }
}
