import { sql } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import type { AuthInstance } from '../auth/index.js'

export type ResetAdminUserPasswordOutcome = 'ok' | 'not_found'

export async function resetAdminUserPassword(
  auth: AuthInstance,
  database: PostgresJsDatabase,
  targetId: string,
  password: string,
): Promise<ResetAdminUserPasswordOutcome> {
  const context = await auth.$context
  const hashedPassword = await context.password.hash(password)
  return database.transaction(async (tx) => {
    const lockedUsers = (await tx.execute(sql`
      select id from auth_users where id = ${targetId} for update
    `)) as unknown as Array<{ id: string }>
    if (lockedUsers.length === 0) return 'not_found' as const

    const updatedAccounts = (await tx.execute(sql`
      update auth_accounts
      set password = ${hashedPassword}, updated_at = now()
      where user_id = ${targetId} and provider_id = 'credential'
      returning id
    `)) as unknown as Array<{ id: string }>
    if (updatedAccounts.length === 0) {
      throw new Error('Credential account not found')
    }

    await tx.execute(sql`
      delete from auth_sessions where user_id = ${targetId}
    `)
    return 'ok' as const
  })
}
