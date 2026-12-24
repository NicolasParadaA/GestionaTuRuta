import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { admin } from 'better-auth/plugins'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import type { AuthEnv } from './config.js'
import { createMailer, MailConfigError, type Mailer } from './mailer.js'
import { authAccounts, authSessions, authUsers, authVerifications } from './schema.js'

export interface CreateAuthOptions {
  mailer?: Mailer | undefined
  nodeEnv?: string | undefined
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function safeErrorSummary(error: unknown): { name?: string; code?: string } {
  if (error instanceof MailConfigError) {
    return { name: 'MailConfigError', code: 'MAIL_NOT_CONFIGURED' }
  }
  const summary: { name?: string; code?: string } = {}
  if (typeof error === 'object' && error !== null) {
    const record = error as Record<string, unknown>
    if (typeof record['name'] === 'string' && /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/u.test(record['name'])) {
      summary.name = record['name']
    }
    if (typeof record['code'] === 'string' && /^[A-Za-z0-9_-]{1,64}$/u.test(record['code'])) {
      summary.code = record['code']
    }
  }
  return summary
}

function logEmailEvent(
  level: 'info' | 'error',
  event: string,
  metadata: Record<string, string>,
): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    event,
    ...metadata,
  }
  if (level === 'error') {
    console.error(JSON.stringify(entry))
  } else {
    console.info(JSON.stringify(entry))
  }
}

function buildEmailHtml(name: string, intro: string, link: string, action: string): string {
  return [
    `<p>Hola ${escapeHtml(name)}:</p>`,
    `<p>${escapeHtml(intro)}</p>`,
    `<p><a href="${escapeHtml(link)}">${escapeHtml(action)}</a></p>`,
    '<p>Si no solicitaste este correo, puedes ignorarlo.</p>',
  ].join('')
}

/**
 * Creates the Better Auth instance bound to an injected Drizzle database.
 * Only programmatic `auth.api` calls are exposed by the application facade;
 * Better Auth's native HTTP handler is intentionally never mounted.
 */
export function createAuth(
  database: PostgresJsDatabase,
  authEnv: AuthEnv,
  options: CreateAuthOptions = {},
) {
  const mailer = options.mailer ?? createMailer(authEnv.SMTP)
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV
  const trustedOrigin = new URL(authEnv.AUTH_BASE_URL).origin
  const authBaseUrl = authEnv.AUTH_BASE_URL

  return betterAuth({
    secret: authEnv.AUTH_SESSION_SECRET,
    baseURL: authBaseUrl,
    basePath: '/auth',
    database: drizzleAdapter(database, {
      provider: 'pg',
      schema: {
        user: authUsers,
        session: authSessions,
        account: authAccounts,
        verification: authVerifications,
      },
    }),
    plugins: [
      admin({
        defaultRole: 'user',
        adminRoles: ['admin'],
      }),
    ],
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      sendResetPassword: async ({ user, token }) => {
        const link = `${authBaseUrl}/restablecer?token=${encodeURIComponent(token)}`
        const subject = 'Restablece tu contraseña en Gestión de rutas'
        const text = [
          `Hola ${user.name}:`,
          '',
          'Recibimos una solicitud para restablecer tu contraseña.',
          'Usa este enlace para crear una nueva contraseña:',
          '',
          link,
          '',
          'Si no solicitaste este cambio, puedes ignorar este correo.',
        ].join('\n')
        try {
          await mailer.send({
            to: user.email,
            subject,
            text,
            html: buildEmailHtml(
              user.name,
              'Recibimos una solicitud para restablecer tu contraseña. Usa este enlace para crear una nueva contraseña:',
              link,
              'Restablecer contraseña',
            ),
          })
          logEmailEvent('info', 'auth_email_sent', {
            kind: 'password_reset',
            userId: user.id,
          })
        } catch (error) {
          logEmailEvent('error', 'auth_email_failed', {
            kind: 'password_reset',
            userId: user.id,
            error: JSON.stringify(safeErrorSummary(error)),
          })
          throw error
        }
      },
    },
    emailVerification: {
      sendVerificationEmail: async ({ user, token }) => {
        const link = `${authBaseUrl}/verificar-correo?token=${encodeURIComponent(token)}`
        const subject = 'Verifica tu correo en Gestión de rutas'
        const text = [
          `Hola ${user.name}:`,
          '',
          'Para activar tu cuenta, verifica tu correo electrónico:',
          '',
          link,
          '',
          'Si no creaste tu cuenta, puedes ignorar este correo.',
        ].join('\n')
        try {
          await mailer.send({
            to: user.email,
            subject,
            text,
            html: buildEmailHtml(
              user.name,
              'Para activar tu cuenta, verifica tu correo electrónico:',
              link,
              'Verificar correo',
            ),
          })
          logEmailEvent('info', 'auth_email_sent', {
            kind: 'email_verification',
            userId: user.id,
          })
        } catch (error) {
          logEmailEvent('error', 'auth_email_failed', {
            kind: 'email_verification',
            userId: user.id,
            error: JSON.stringify(safeErrorSummary(error)),
          })
          throw error
        }
      },
    },
    trustedOrigins: [trustedOrigin],
    advanced: {
      useSecureCookies: nodeEnv === 'production',
    },
  })
}

export type AuthInstance = ReturnType<typeof createAuth>
