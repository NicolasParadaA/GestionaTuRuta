import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { asRecord, toPublicUser, type PublicUser } from './middleware.js'
import type { AuthInstance } from './server.js'

async function readCredentialPasswordHash(
  database: PostgresJsDatabase,
  email: string,
): Promise<string | null> {
  const rows = (await database.execute(sql`
    select a.password
    from auth_users u
    join auth_accounts a
      on a.user_id = u.id
     and a.provider_id = 'credential'
     and a.account_id = u.id
    where u.email = ${email.toLowerCase()}
    limit 1
  `)) as unknown as Array<{ password?: unknown }>
  const password = rows[0]?.password
  return typeof password === 'string' ? password : null
}

export interface PasswordSignInInput {
  email: string
  password: string
}

export interface PasswordSignInResult {
  revoked: boolean
  user: PublicUser
  headers: Headers
}

export async function signInWithPassword(
  auth: AuthInstance,
  database: PostgresJsDatabase,
  input: PasswordSignInInput,
  headers: Headers,
): Promise<PasswordSignInResult> {
  const passwordSnapshot = await readCredentialPasswordHash(database, input.email)
  const result = await auth.api.signInEmail({
    body: {
      email: input.email,
      password: input.password,
    },
    headers,
    returnHeaders: true,
  })
  const responseRecord = asRecord(result.response)
  const rawToken = responseRecord?.['token']
  const token = typeof rawToken === 'string' && rawToken !== '' ? rawToken : null
  const user = toPublicUser(responseRecord?.['user'])
  const revoked = await database.transaction(async (tx) => {
    const locked = (await tx.execute(sql`
      select id from auth_users where id = ${user.id} for update
    `)) as unknown as Array<{ id: string }>
    if (locked.length === 0) {
      if (token !== null) {
        await tx.execute(sql`delete from auth_sessions where token = ${token}`)
      }
      return true
    }
    const currentRows = (await tx.execute(sql`
      select password from auth_accounts
      where user_id = ${user.id}
        and provider_id = 'credential'
        and account_id = ${user.id}
      limit 1
    `)) as unknown as Array<{ password?: unknown }>
    const currentPassword =
      typeof currentRows[0]?.password === 'string' ? currentRows[0].password : null
    if (
      passwordSnapshot !== null &&
      currentPassword !== null &&
      currentPassword === passwordSnapshot
    ) {
      return false
    }
    if (token !== null) {
      await tx.execute(sql`
        delete from auth_sessions
        where token = ${token} and user_id = ${user.id}
      `)
    }
    return true
  })
  return { revoked, user, headers: result.headers }
}

export type ResetPasswordOutcome = 'ok' | 'invalid'

export async function resetPasswordWithToken(
  auth: AuthInstance,
  database: PostgresJsDatabase,
  token: string,
  password: string,
): Promise<ResetPasswordOutcome> {
  const context = await auth.$context
  const hashedPassword = await context.password.hash(password)
  const identifier = `reset-password:${token}`
  return database.transaction(async (tx) => {
    const verificationRows = (await tx.execute(sql`
      select value, (expires_at > now()) as valid
      from auth_verifications
      where identifier = ${identifier}
      order by created_at desc
      limit 1
      for update
    `)) as unknown as Array<{ value?: unknown; valid?: unknown }>
    const verification = verificationRows[0]
    if (
      verification === undefined ||
      verification.valid !== true ||
      typeof verification.value !== 'string' ||
      verification.value === ''
    ) {
      return 'invalid' as const
    }

    const userId = verification.value
    const lockedUsers = (await tx.execute(sql`
      select id from auth_users where id = ${userId} for update
    `)) as unknown as Array<{ id: string }>
    if (lockedUsers.length === 0) return 'invalid' as const

    await tx.execute(sql`
      delete from auth_verifications where identifier = ${identifier}
    `)
    await tx.execute(sql`
      delete from auth_sessions where user_id = ${userId}
    `)
    const updatedAccounts = (await tx.execute(sql`
      update auth_accounts
      set password = ${hashedPassword}, updated_at = now()
      where user_id = ${userId}
        and provider_id = 'credential'
        and account_id = ${userId}
      returning id
    `)) as unknown as Array<{ id: string }>
    if (updatedAccounts.length === 0) {
      await tx.execute(sql`
        insert into auth_accounts (
          id, account_id, provider_id, user_id, password, created_at, updated_at
        )
        values (
          ${randomUUID()}, ${userId}, 'credential', ${userId},
          ${hashedPassword}, now(), now()
        )
      `)
    }
    return 'ok' as const
  })
}
