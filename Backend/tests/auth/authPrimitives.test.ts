import assert from 'node:assert/strict'
import test from 'node:test'
import { DEFAULT_AUTH_BASE_URL, parseAuthEnv } from '../../src/features/auth/config.js'
import {
  MailConfigError,
  UnconfiguredMailer,
  createMailer,
  isMailerConfigured,
} from '../../src/features/auth/mailer.js'
import {
  TEST_AUTH_BASE_URL,
  TEST_AUTH_PASSWORD,
  TEST_AUTH_SESSION_SECRET,
} from '../support/auth.js'
import { hashPassword, verifyPassword } from '../../src/features/auth/password.js'

const VALID_ENV = {
  AUTH_SESSION_SECRET: TEST_AUTH_SESSION_SECRET,
  AUTH_BASE_URL: TEST_AUTH_BASE_URL,
}

test('parseAuthEnv acepta el entorno Better Auth sin exigir las variables antiguas', () => {
  const parsed = parseAuthEnv({
    AUTH_SESSION_SECRET: ` ${TEST_AUTH_SESSION_SECRET} `,
    AUTH_BASE_URL: ' https://rutas.example.test/ ',
  })

  assert.equal(parsed.AUTH_SESSION_SECRET, TEST_AUTH_SESSION_SECRET)
  assert.equal(parsed.AUTH_BASE_URL, 'https://rutas.example.test')
  assert.equal(parsed.SMTP, null)

  const legacyEnv = parseAuthEnv({
    ...VALID_ENV,
    NODE_ENV: 'test',
  })
  assert.equal(legacyEnv.AUTH_BASE_URL, TEST_AUTH_BASE_URL)
})

test('parseAuthEnv usa una URL local por defecto y valida protocolo http/https', () => {
  const parsed = parseAuthEnv({ AUTH_SESSION_SECRET: TEST_AUTH_SESSION_SECRET })
  assert.equal(parsed.AUTH_BASE_URL, DEFAULT_AUTH_BASE_URL)
  assert.match(parsed.AUTH_BASE_URL, /^http:\/\/localhost:\d+$/)

  for (const invalid of ['no-es-url', 'ftp://app.example.test', 'file:///tmp/app']) {
    assert.throws(
      () => parseAuthEnv({ ...VALID_ENV, AUTH_BASE_URL: invalid }),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /AUTH_BASE_URL/)
        return true
      },
    )
  }
})

test('parseAuthEnv exige AUTH_SESSION_SECRET de al menos 32 caracteres sin filtrarlo', () => {
  for (const secret of [undefined, '', 'corto', 'x'.repeat(31), ' '.repeat(32)]) {
    assert.throws(
      () =>
        parseAuthEnv({
          ...VALID_ENV,
          AUTH_SESSION_SECRET: secret,
        }),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /AUTH_SESSION_SECRET/)
        if (typeof secret === 'string' && secret !== '') {
          assert.equal(error.message.includes(secret), false)
        }
        return true
      },
    )
  }

  const minLength = parseAuthEnv({
    ...VALID_ENV,
    AUTH_SESSION_SECRET: 's'.repeat(32),
  })
  assert.equal(minLength.AUTH_SESSION_SECRET, 's'.repeat(32))
})

test('parseAuthEnv parsea SMTP opcional y rechaza configuración inválida sin filtrar secretos', () => {
  const parsed = parseAuthEnv({
    ...VALID_ENV,
    SMTP_HOST: 'smtp.example.test',
    SMTP_PORT: '465',
    SMTP_SECURE: 'true',
    SMTP_USER: 'correo',
    SMTP_PASS: 'super-secreta-smtp',
    SMTP_FROM: 'Gestiona Tu Ruta <no-reply@example.test>',
  })
  assert.deepStrictEqual(parsed.SMTP, {
    host: 'smtp.example.test',
    port: 465,
    secure: true,
    user: 'correo',
    pass: 'super-secreta-smtp',
    from: 'Gestiona Tu Ruta <no-reply@example.test>',
  })

  const defaults = parseAuthEnv({
    ...VALID_ENV,
    SMTP_HOST: 'smtp.example.test',
    SMTP_FROM: 'no-reply@example.test',
  })
  assert.deepStrictEqual(defaults.SMTP, {
    host: 'smtp.example.test',
    port: 587,
    secure: false,
    user: null,
    pass: null,
    from: 'no-reply@example.test',
  })

  const invalidCases: Array<Record<string, string>> = [
    { SMTP_HOST: 'smtp.example.test' },
    { SMTP_FROM: 'no-reply@example.test' },
    { SMTP_HOST: 'smtp.example.test', SMTP_FROM: 'no-reply@example.test', SMTP_PORT: '0' },
    { SMTP_HOST: 'smtp.example.test', SMTP_FROM: 'no-reply@example.test', SMTP_PORT: '70000' },
    { SMTP_HOST: 'smtp.example.test', SMTP_FROM: 'no-reply@example.test', SMTP_SECURE: 'quizas' },
    {
      SMTP_HOST: 'smtp.example.test',
      SMTP_FROM: 'no-reply@example.test',
      SMTP_USER: 'solo-usuario',
    },
    {
      SMTP_HOST: 'smtp.example.test',
      SMTP_FROM: 'no-reply@example.test',
      SMTP_PASS: 'solo-password-secreta',
    },
  ]

  for (const smtpEnv of invalidCases) {
    assert.throws(
      () => parseAuthEnv({ ...VALID_ENV, ...smtpEnv }),
      (error: unknown) => {
        assert.ok(error instanceof Error)
        assert.match(error.message, /SMTP_/)
        assert.equal(error.message.includes('solo-password-secreta'), false)
        assert.equal(error.message.includes('super-secreta-smtp'), false)
        return true
      },
    )
  }
})

test('el mailer no configurado falla con un error tipado seguro', async () => {
  const mailer = createMailer(null)
  assert.ok(mailer instanceof UnconfiguredMailer)
  assert.equal(isMailerConfigured(mailer), false)

  await assert.rejects(
    () =>
      mailer.send({
        to: 'conductor@example.test',
        subject: 'Prueba',
        text: 'Contenido',
      }),
    (error: unknown) => {
      assert.ok(error instanceof MailConfigError)
      assert.equal(error.name, 'MailConfigError')
      assert.equal(error.code, 'MAIL_NOT_CONFIGURED')
      return true
    },
  )

  const smtpMailer = createMailer({
    host: 'smtp.example.test',
    port: 587,
    secure: false,
    user: null,
    pass: null,
    from: 'no-reply@example.test',
  })
  assert.equal(isMailerConfigured(smtpMailer), true)
})

test('password helpers reexportan el hash por defecto de Better Auth', async () => {
  const hash = await hashPassword(TEST_AUTH_PASSWORD)
  assert.equal(hash.includes(TEST_AUTH_PASSWORD), false)
  assert.equal(await verifyPassword({ hash, password: TEST_AUTH_PASSWORD }), true)
  assert.equal(await verifyPassword({ hash, password: 'otra-clave' }), false)
})
