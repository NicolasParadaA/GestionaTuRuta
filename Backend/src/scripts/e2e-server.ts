import { readdir, readFile } from 'node:fs/promises'
import type { Server } from 'node:http'
import express, { type Express, type Request } from 'express'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { createApp } from '../app.js'
import type { MailMessage, Mailer } from '../auth/mailer.js'
import { hashPassword } from '../auth/password.js'
import { resolvePort } from '../config.js'
import { parseDatabaseEnv, type DatabaseEnv } from '../env.js'
import { loadLocalEnv } from '../loadEnv.js'
import { createDatabaseClient, createPostgresOptions } from '../postgresConfig.js'

const E2E_SCHEMA_PREFIX = 'gestion_rutas_e2e'
const DEFAULT_E2E_SCHEMA = E2E_SCHEMA_PREFIX
const E2E_SCHEMA_HEADER = 'x-e2e-schema'
const DEFAULT_E2E_API_PORT = 3210
const MIGRATIONS_DIR = new URL('../../drizzle/', import.meta.url)
const DEFAULT_E2E_AUTH_EMAIL = 'conductor@example.test'
const DEFAULT_E2E_AUTH_NAME = 'Conductor'
const DEFAULT_E2E_AUTH_PASSWORD = 'clave-de-prueba'
const DEFAULT_E2E_ADMIN_EMAIL = 'admin@example.test'
const DEFAULT_E2E_ADMIN_NAME = 'Administrador'
const DEFAULT_E2E_ADMIN_PASSWORD = 'clave-admin-prueba'
const DEFAULT_E2E_UNVERIFIED_EMAIL = 'pendiente@example.test'
const DEFAULT_E2E_UNVERIFIED_NAME = 'Pendiente'
const DEFAULT_E2E_UNVERIFIED_PASSWORD = 'clave-pendiente'
const DEFAULT_E2E_AUTH_SESSION_SECRET =
  'e2e-session-secret-with-at-least-32-characters'
const DEFAULT_E2E_AUTH_BASE_URL = 'http://127.0.0.1:5199'

/**
 * El servidor E2E usa la autenticación real de la app (sin bypass): si el entorno
 * no define la configuración Better Auth, completa valores de prueba locales.
 */
function configureE2eAuthEnv(): void {
  if (
    process.env.AUTH_SESSION_SECRET === undefined ||
    process.env.AUTH_SESSION_SECRET.trim() === ''
  ) {
    process.env.AUTH_SESSION_SECRET = DEFAULT_E2E_AUTH_SESSION_SECRET
  }
  if (
    process.env.AUTH_BASE_URL === undefined ||
    process.env.AUTH_BASE_URL.trim() === ''
  ) {
    process.env.AUTH_BASE_URL = DEFAULT_E2E_AUTH_BASE_URL
  }
}

interface E2eSeedUser {
  id: string
  name: string
  email: string
  password: string
  role: 'user' | 'admin'
  emailVerified: boolean
}

const passwordHashes = new Map<string, Promise<string>>()

function e2ePasswordHash(password: string): Promise<string> {
  let hash = passwordHashes.get(password)
  if (hash === undefined) {
    hash = hashPassword(password)
    passwordHashes.set(password, hash)
  }
  return hash
}

function seedUsers(): readonly E2eSeedUser[] {
  return [
    {
      id: 'e2e-default-user',
      name: DEFAULT_E2E_AUTH_NAME,
      email: DEFAULT_E2E_AUTH_EMAIL,
      password: process.env.E2E_AUTH_PASSWORD?.trim() || DEFAULT_E2E_AUTH_PASSWORD,
      role: 'user',
      emailVerified: true,
    },
    {
      id: 'e2e-admin-user',
      name: DEFAULT_E2E_ADMIN_NAME,
      email: DEFAULT_E2E_ADMIN_EMAIL,
      password: DEFAULT_E2E_ADMIN_PASSWORD,
      role: 'admin',
      emailVerified: true,
    },
    {
      id: 'e2e-unverified-user',
      name: DEFAULT_E2E_UNVERIFIED_NAME,
      email: DEFAULT_E2E_UNVERIFIED_EMAIL,
      password: DEFAULT_E2E_UNVERIFIED_PASSWORD,
      role: 'user',
      emailVerified: false,
    },
  ]
}

async function seedE2eUsers(client: postgres.Sql): Promise<void> {
  const users = seedUsers()
  const userValues: string[] = []
  const userParams: unknown[] = []
  const accountValues: string[] = []
  const accountParams: unknown[] = []

  for (const user of users) {
    const passwordHash = await e2ePasswordHash(user.password)
    const userIndex = userParams.length
    userValues.push(
      `($${userIndex + 1}, $${userIndex + 2}, $${userIndex + 3}, $${userIndex + 4}, $${userIndex + 5}, false, null, null, now(), now())`,
    )
    userParams.push(user.id, user.name, user.email, user.emailVerified, user.role)

    const accountIndex = accountParams.length
    accountValues.push(
      `($${accountIndex + 1}, $${accountIndex + 2}, 'credential', $${accountIndex + 3}, $${accountIndex + 4}, now(), now())`,
    )
    accountParams.push(`${user.id}-credential`, user.id, user.id, passwordHash)
  }

  await client.unsafe(
    `INSERT INTO auth_users ("id", "name", "email", "email_verified", "role", "banned", "ban_reason", "ban_expires", "created_at", "updated_at")
     VALUES ${userValues.join(', ')}`,
    userParams as postgres.ParameterOrFragment<never>[],
  )
  await client.unsafe(
    `INSERT INTO auth_accounts ("id", "account_id", "provider_id", "user_id", "password", "created_at", "updated_at")
     VALUES ${accountValues.join(', ')}`,
    accountParams as postgres.ParameterOrFragment<never>[],
  )
}

interface CapturedMailMessage extends MailMessage {
  links: string[]
  sentAt: string
}

function linksFromMessage(message: MailMessage): string[] {
  const content = `${message.text}\n${message.html ?? ''}`
  const matches = content.match(/https?:\/\/[^\s"'<>]+/gu) ?? []
  const links = new Set<string>()
  for (const raw of matches) {
    const candidate = raw.replace(/[),.;]+$/u, '')
    try {
      links.add(new URL(candidate).toString())
    } catch {
      // Ignore fragments that are not valid URLs.
    }
  }
  return [...links]
}

function createCapturedMailer(): {
  mailer: Mailer
  messages: CapturedMailMessage[]
} {
  const messages: CapturedMailMessage[] = []
  return {
    messages,
    mailer: {
      configured: true,
      async send(message: MailMessage): Promise<void> {
        messages.push({
          ...message,
          links: linksFromMessage(message),
          sentAt: new Date().toISOString(),
        })
      },
    },
  }
}

type WorkerContext = {
  client: postgres.Sql
  app: Express
  mail: CapturedMailMessage[]
}

async function readMigrationStatements(): Promise<string[]> {
  const fileNames = (await readdir(MIGRATIONS_DIR)).filter((name) => name.endsWith('.sql')).sort()
  const statements: string[] = []

  for (const fileName of fileNames) {
    const sql = await readFile(new URL(fileName, MIGRATIONS_DIR), 'utf8')
    for (const chunk of sql.split('--> statement-breakpoint')) {
      const statement = chunk.trim()
      if (statement !== '') statements.push(statement)
    }
  }

  return statements
}

function isValidSchemaName(value: string): boolean {
  return value === E2E_SCHEMA_PREFIX || new RegExp(`^${E2E_SCHEMA_PREFIX}_[a-z0-9]+$`).test(value)
}

function schemaFromRequest(request: Request): string {
  const header = request.header(E2E_SCHEMA_HEADER)?.trim()
  const schema = header === undefined || header === '' ? DEFAULT_E2E_SCHEMA : header
  if (!isValidSchemaName(schema)) {
    throw new Error(`Invalid E2E schema: ${schema}`)
  }
  return schema
}

async function schemaNames(client: postgres.Sql): Promise<string[]> {
  const rows = await client<{ schema_name: string }[]>`
    SELECT schema_name
    FROM information_schema.schemata
    WHERE schema_name LIKE ${`${E2E_SCHEMA_PREFIX}%`}
  `
  return rows.map((row) => row.schema_name).filter(isValidSchemaName)
}

async function dropAllE2eSchemas(client: postgres.Sql): Promise<void> {
  for (const schema of await schemaNames(client)) {
    await client.unsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`)
  }
}

async function runDropMode(client: postgres.Sql): Promise<void> {
  try {
    await dropAllE2eSchemas(client)
  } finally {
    await client.end({ timeout: 5 })
  }
}

async function runServer(client: postgres.Sql, databaseEnv: DatabaseEnv): Promise<void> {
  await dropAllE2eSchemas(client)
  const migrationStatements = await readMigrationStatements()
  const contexts = new Map<string, WorkerContext>()

  const contextFor = async (schema: string): Promise<WorkerContext> => {
    const existing = contexts.get(schema)
    if (existing !== undefined) return existing

    const workerClient = postgres(databaseEnv.DATABASE_URL, {
      ...createPostgresOptions(databaseEnv, { max: 1, onnotice: () => {} }),
      connection: { search_path: schema },
    })
    try {
      await workerClient.unsafe(`CREATE SCHEMA "${schema}"`)
      await workerClient.unsafe(`SET search_path TO "${schema}"`)
      for (const statement of migrationStatements) {
        await workerClient.unsafe(statement)
      }
      await seedE2eUsers(workerClient)
    } catch (error) {
      await workerClient.end({ timeout: 5 }).catch(() => {})
      throw error
    }

    const capturedMail = createCapturedMailer()
    const context: WorkerContext = {
      client: workerClient,
      app: createApp(drizzle(workerClient), { mailer: capturedMail.mailer }),
      mail: capturedMail.messages,
    }
    contexts.set(schema, context)
    return context
  }

  const port = resolvePort(process.env.E2E_API_PORT?.trim() || String(DEFAULT_E2E_API_PORT))
  const app = express()

  app.get('/__e2e/mail', (request, response, next) => {
    void (async () => {
      const schema = schemaFromRequest(request)
      const context = await contextFor(schema)
      response.status(200).json({ messages: context.mail })
    })().catch(next)
  })

  app.post('/__e2e/reset', (request, response, next) => {
    void (async () => {
      const schema = schemaFromRequest(request)
      const context = await contextFor(schema)
      await context.client.unsafe(`DELETE FROM "${schema}".expenses`)
      await context.client.unsafe(`DELETE FROM "${schema}".advances`)
      await context.client.unsafe(`DELETE FROM "${schema}".fuel_loads`)
      await context.client.unsafe(`DELETE FROM "${schema}".trips`)
      await context.client.unsafe(`DELETE FROM "${schema}".auth_verifications`)
      await context.client.unsafe(`DELETE FROM "${schema}".auth_users`)
      await seedE2eUsers(context.client)
      context.mail.length = 0
      response.status(204).end()
    })().catch(next)
  })

  app.use((request, response, next) => {
    void (async () => {
      const schema = schemaFromRequest(request)
      const context = await contextFor(schema)
      context.app(request, response, next)
    })().catch(next)
  })

  app.use(
    (
      error: unknown,
      _request: Request,
      response: express.Response,
      _next: express.NextFunction,
    ) => {
      console.error('[e2e-api] request failed:', error)
      if (!response.headersSent) response.status(500).json({ error: { message: 'E2E API error' } })
    },
  )

  const server = await new Promise<Server>((resolve) => {
    const listener = app.listen(port, '127.0.0.1', () => resolve(listener))
  })
  console.info(`[e2e-api] listening on http://127.0.0.1:${port} (schemas ${E2E_SCHEMA_PREFIX}*)`)

  let shuttingDown = false
  const shutdown = (): void => {
    if (shuttingDown) return
    shuttingDown = true

    server.close(() => {
      void (async () => {
        try {
          for (const context of contexts.values()) {
            try {
              await context.client.end({ timeout: 5 })
            } catch {
              // The process is exiting anyway.
            }
          }
          await dropAllE2eSchemas(client)
        } catch {
          // Best-effort cleanup; `e2e:drop` removes the schemas after the suite.
        } finally {
          try {
            await client.end({ timeout: 5 })
          } catch {
            // The process is exiting anyway.
          }
          process.exit(0)
        }
      })()
    })
    server.closeAllConnections()
  }

  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}

async function main(): Promise<void> {
  loadLocalEnv()
  configureE2eAuthEnv()
  const databaseEnv = parseDatabaseEnv({ ...process.env, NODE_ENV: 'test' })
  const client = createDatabaseClient(databaseEnv, { max: 1, onnotice: () => {} })

  try {
    if (process.argv.includes('--drop')) {
      await runDropMode(client)
    } else {
      await runServer(client, databaseEnv)
    }
  } catch (error) {
    try {
      await dropAllE2eSchemas(client)
    } catch {
      // Best-effort cleanup of the isolated schemas on startup failures.
    }
    try {
      await client.end({ timeout: 5 })
    } catch {
      // Ignore close errors while reporting the original failure.
    }
    throw error
  }
}

main().catch((error: unknown) => {
  console.error('[e2e-api] failed:', error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
