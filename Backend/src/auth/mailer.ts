import nodemailer from 'nodemailer'
import type { SmtpEnv } from './config.js'

export interface MailMessage {
  to: string
  subject: string
  text: string
  html?: string
}

export interface Mailer {
  readonly configured?: boolean
  send(message: MailMessage): Promise<void>
}

export class MailConfigError extends Error {
  readonly code = 'MAIL_NOT_CONFIGURED'

  constructor(message = 'Email delivery is not configured') {
    super(message)
    this.name = 'MailConfigError'
  }
}

export class UnconfiguredMailer implements Mailer {
  readonly configured = false

  async send(): Promise<void> {
    throw new MailConfigError()
  }
}

export class SmtpMailer implements Mailer {
  readonly configured = true
  private readonly transport: ReturnType<typeof nodemailer.createTransport>
  private readonly from: string

  constructor(config: SmtpEnv) {
    const authOptions =
      config.user !== null && config.pass !== null
        ? { user: config.user, pass: config.pass }
        : undefined
    this.transport = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      ...(authOptions === undefined ? {} : { auth: authOptions }),
    })
    this.from = config.from
  }

  async send(message: MailMessage): Promise<void> {
    const options = {
      from: this.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      ...(message.html === undefined ? {} : { html: message.html }),
    }
    await this.transport.sendMail(options)
  }
}

export function createMailer(config: SmtpEnv | null): Mailer {
  return config === null ? new UnconfiguredMailer() : new SmtpMailer(config)
}

export function isMailerConfigured(mailer: Mailer): boolean {
  return mailer.configured !== false
}
