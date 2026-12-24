import { pathToFileURL } from 'node:url'
import { drizzle } from 'drizzle-orm/postgres-js'
import { createAdminUser } from '../auth/admin.js'
import { parseAuthEnv } from '../auth/config.js'
import { createMailer } from '../auth/mailer.js'
import { createAuth } from '../auth/server.js'
import { parseDatabaseEnv } from '../env.js'
import { loadLocalEnv } from '../loadEnv.js'
import { createDatabaseClient } from '../postgresConfig.js'

interface AdminScriptInput {
  name: string
  email: string
  password: string
}

function readFlag(args: string[], name: string): string | undefined {
  const prefix = `--${name}=`
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index]
    if (arg === undefined) continue
    if (arg.startsWith(prefix)) {
      const value = arg.slice(prefix.length)
      return value === '' ? undefined : value
    }
    if (arg === `--${name}`) {
      const value = args[index + 1]
      if (value !== undefined && !value.startsWith('--')) return value
    }
  }
  return undefined
}

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY === true) return ''
  let content = ''
  for await (const chunk of process.stdin) {
    content += typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString('utf8')
  }
  return content.replace(/\r?\n$/u, '')
}

function readEnv(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name]
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

/** Reads admin credentials from flags, environment variables or piped stdin. */
export async function readCreateAdminInput(
  args: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
): Promise<AdminScriptInput> {
  const name = readFlag(args, 'name') ?? readEnv(env, 'ADMIN_NAME')
  const email = readFlag(args, 'email') ?? readEnv(env, 'ADMIN_EMAIL')
  const password =
    readFlag(args, 'password') ??
    readEnv(env, 'ADMIN_PASSWORD') ??
    (await readStdin())

  const missing: string[] = []
  if (name === undefined) missing.push('name')
  if (email === undefined) missing.push('email')
  if (password === undefined || password === '') missing.push('password')
  if (missing.length > 0) {
    throw new Error(
      `Missing admin input: ${missing.join(', ')}. Use --name/--email/--password, ADMIN_NAME/ADMIN_EMAIL/ADMIN_PASSWORD, or pipe the password through stdin.`,
    )
  }

  return {
    name: name as string,
    email: email as string,
    password: password as string,
  }
}

async function main(): Promise<void> {
  loadLocalEnv()
  const input = await readCreateAdminInput()
  const databaseEnv = parseDatabaseEnv(process.env)
  const authEnv = parseAuthEnv(process.env)
  const client = createDatabaseClient(databaseEnv, {
    max: 1,
    query_timeout: 0,
    onnotice: () => {},
  })

  try {
    const database = drizzle(client)
    const auth = createAuth(database, authEnv, {
      mailer: createMailer(authEnv.SMTP),
      nodeEnv: process.env.NODE_ENV,
    })
    const user = await createAdminUser(auth, input)
    console.info(
      JSON.stringify({
        status: 'ok',
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          emailVerified: user.emailVerified,
        },
      }),
    )
  } finally {
    await client.end({ timeout: 5 })
  }
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href

if (isMain) {
  main().catch((error: unknown) => {
    console.error(
      `[auth] admin bootstrap failed: ${error instanceof Error ? error.message : String(error)}`,
    )
    process.exitCode = 1
  })
}
