import { z } from 'zod'

const postgresUrlSchema = z
  .string({ error: 'DATABASE_URL is required' })
  .trim()
  .min(1, 'DATABASE_URL is required')
  .refine((value) => {
    try {
      const url = new URL(value)
      return url.protocol === 'postgres:' || url.protocol === 'postgresql:'
    } catch {
      return false
    }
  }, 'DATABASE_URL must be a PostgreSQL connection string')

const databaseEnvSchema = z.object({
  DATABASE_URL: postgresUrlSchema,
})

export type DatabaseEnv = z.infer<typeof databaseEnvSchema>

/** Parses and validates the database environment without exposing the URL in errors. */
export function parseDatabaseEnv(env: NodeJS.ProcessEnv): DatabaseEnv {
  const parsed = databaseEnvSchema.safeParse(env)

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ')
    throw new Error(`Invalid database environment: ${details}`)
  }

  return parsed.data
}
