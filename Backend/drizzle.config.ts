import { config } from 'dotenv'
import { defineConfig } from 'drizzle-kit'

config({ quiet: true })

const databaseUrl = process.env.DATABASE_URL?.trim()
if (databaseUrl === undefined || databaseUrl === '') {
  throw new Error('DATABASE_URL is required in the environment')
}

export default defineConfig({
  schema: [
    './src/features/fletes/tripSchema.ts',
    './src/features/fletes/expenseSchema.ts',
    './src/features/auth/schema.ts',
  ],
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: { url: databaseUrl },
})
