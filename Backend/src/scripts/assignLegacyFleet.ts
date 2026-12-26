import { pathToFileURL } from 'node:url'
import { drizzle } from 'drizzle-orm/postgres-js'
import {
  assignLegacyFleet,
  LegacyFleetAssignmentError,
} from '../features/users/index.js'
import { parseDatabaseEnv } from '../shared/env.js'
import { loadLocalEnv } from '../shared/loadEnv.js'
import { createDatabaseClient } from '../shared/postgresConfig.js'

const USAGE = 'Usage: npx tsx src/scripts/assignLegacyFleet.ts --email <email>'

function readFlag(args: string[], name: string): string | undefined {
  const prefix = `--${name}=`
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg === undefined) continue
    if (arg.startsWith(prefix)) {
      const value = arg.slice(prefix.length)
      return value.trim() === '' ? undefined : value
    }
    if (arg === `--${name}`) {
      const value = args[index + 1]
      if (value !== undefined && !value.startsWith('--') && value.trim() !== '') return value
    }
  }
  return undefined
}

export function readLegacyFleetEmail(args: string[] = process.argv.slice(2)): string {
  const email = readFlag(args, 'email')
  if (email === undefined) {
    throw new LegacyFleetAssignmentError(`Missing target email. ${USAGE}`)
  }
  return email
}

async function main(): Promise<void> {
  loadLocalEnv()
  const email = readLegacyFleetEmail()
  const databaseEnv = parseDatabaseEnv(process.env)
  const client = createDatabaseClient(databaseEnv, {
    max: 1,
    query_timeout: 0,
    onnotice: () => {},
  })

  try {
    const database = drizzle(client)
    const result = await assignLegacyFleet(database, email)
    console.info(JSON.stringify({ status: 'ok', ...result }))
  } finally {
    await client.end({ timeout: 5 })
  }
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href

if (isMain) {
  main().catch((error: unknown) => {
    console.error(
      `[users] legacy fleet assignment failed: ${error instanceof Error ? error.message : String(error)}`,
    )
    process.exitCode = 1
  })
}
