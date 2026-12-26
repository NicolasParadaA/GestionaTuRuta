import { sql } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { z } from 'zod'
import { isUserDisabled } from '../auth/index.js'

export const LEGACY_FLEET_OWNER_ID = 'legacy-fleet-owner'

const targetEmailSchema = z.string().trim().email()

export interface LegacyFleetAssignmentResult {
  target: {
    id: string
    email: string
    role: string
  }
  moved: {
    trips: number
    expenses: number
  }
}

export class LegacyFleetAssignmentError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LegacyFleetAssignmentError'
  }
}

interface TargetUserRow {
  id: string
  email: string
  role: string
  emailVerified: boolean
  banned: boolean | null
  banExpires: Date | string | null
}

interface CountRow {
  count: number | string
}

/**
 * Moves fleet rows held by the legacy placeholder to an existing, active,
 * email-verified regular `user` account. The placeholder is locked for the
 * transaction so concurrent assignments cannot both claim the same rows;
 * administrators, disabled accounts and unverified accounts are rejected.
 */
export async function assignLegacyFleet(
  database: PostgresJsDatabase,
  targetEmail: string,
): Promise<LegacyFleetAssignmentResult> {
  const parsedEmail = targetEmailSchema.safeParse(targetEmail)
  if (!parsedEmail.success) {
    throw new LegacyFleetAssignmentError('Invalid target email')
  }
  const email = parsedEmail.data.toLowerCase()

  return database.transaction(async (tx) => {
    const placeholders = (await tx.execute(sql`
      select id from auth_users where id = ${LEGACY_FLEET_OWNER_ID} for update
    `)) as unknown as Array<{ id: string }>
    if (placeholders.length === 0) {
      throw new LegacyFleetAssignmentError('No pending legacy fleet to assign')
    }

    const targets = (await tx.execute(sql`
      select id, email, role,
             email_verified as "emailVerified",
             banned,
             ban_expires as "banExpires"
      from auth_users
      where lower(email) = ${email} and id <> ${LEGACY_FLEET_OWNER_ID}
      limit 1
    `)) as unknown as TargetUserRow[]
    const target = targets[0]
    if (target === undefined) {
      throw new LegacyFleetAssignmentError('Target user not found')
    }
    if (target.role !== 'user') {
      throw new LegacyFleetAssignmentError('Target user must have role user')
    }
    if (
      isUserDisabled({
        banned: target.banned,
        banExpires: target.banExpires,
      })
    ) {
      throw new LegacyFleetAssignmentError('Target user is disabled')
    }
    if (target.emailVerified !== true) {
      throw new LegacyFleetAssignmentError('Target user email is not verified')
    }

    const movedTrips = (await tx.execute(sql`
      with moved as (
        update trips
        set user_id = ${target.id}
        where user_id = ${LEGACY_FLEET_OWNER_ID}
        returning id
      )
      select count(*)::int as count from moved
    `)) as unknown as CountRow[]
    const movedExpenses = (await tx.execute(sql`
      with moved as (
        update expenses
        set user_id = ${target.id}
        where user_id = ${LEGACY_FLEET_OWNER_ID}
        returning id
      )
      select count(*)::int as count from moved
    `)) as unknown as CountRow[]

    const deleted = (await tx.execute(sql`
      delete from auth_users
      where id = ${LEGACY_FLEET_OWNER_ID}
      returning id
    `)) as unknown as Array<{ id: string }>
    if (deleted.length === 0) {
      throw new LegacyFleetAssignmentError('No pending legacy fleet to assign')
    }

    return {
      target: { id: target.id, email: target.email, role: target.role },
      moved: {
        trips: Number(movedTrips[0]?.count ?? 0),
        expenses: Number(movedExpenses[0]?.count ?? 0),
      },
    }
  })
}
