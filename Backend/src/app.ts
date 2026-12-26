import express, { type Express } from 'express'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import {
  createAuth,
  createAuthMiddleware,
  createMailer,
  createRequireAuth,
  parseAuthEnv,
  type Mailer,
} from './features/auth/index.js'
import {
  createExpenseRouter,
  createTripExpenseRouter,
  createTripRouter,
  mapFletesHttpError,
} from './features/fletes/index.js'
import {
  createAdminUsersRouter,
  createRequireAdmin,
} from './features/users/index.js'
import { resolveReadinessTimeoutMs } from './shared/config.js'
import { requestContextMiddleware, createRouteBaseMiddleware } from './shared/httpContext.js'
import { createErrorHandler, notFoundHandler } from './shared/httpErrors.js'
import { createHealthHandler, createReadinessHandler } from './shared/readiness.js'

export interface CreateAppOptions {
  mailer?: Mailer | undefined
  env?: NodeJS.ProcessEnv | undefined
}

/** Builds the configured Express application without opening a socket. */
export function createApp(
  database: PostgresJsDatabase,
  options: CreateAppOptions = {},
): Express {
  const app = express()
  const env = options.env ?? process.env
  const readinessTimeoutMs = resolveReadinessTimeoutMs(env.READINESS_TIMEOUT_MS)
  const authEnv = parseAuthEnv(env)
  const mailer = options.mailer ?? createMailer(authEnv.SMTP)
  const auth = createAuth(database, authEnv, { mailer, nodeEnv: env.NODE_ENV })
  const requireSession = createRequireAuth(auth)

  app.disable('x-powered-by')
  app.use(requestContextMiddleware)

  for (const mountPath of ['/expenses', '/trips', '/admin/users'] as const) {
    app.use(mountPath, createRouteBaseMiddleware(mountPath))
    app.use(mountPath, requireSession)
  }
  app.use('/admin/users', createRequireAdmin())

  app.use(express.json({ limit: '100kb' }))

  app.get('/health', createHealthHandler())

  app.get('/ready', createReadinessHandler(database, readinessTimeoutMs))

  app.use('/auth', ...createAuthMiddleware(auth, mailer, database))

  app.use('/expenses', createExpenseRouter(database))
  app.use('/trips', createTripExpenseRouter(database))
  app.use('/trips', createTripRouter(database))
  app.use('/admin/users', createAdminUsersRouter(auth, mailer, database))

  app.use(notFoundHandler)
  app.use(createErrorHandler(mapFletesHttpError))

  return app
}
