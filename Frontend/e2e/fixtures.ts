import {
  test as base,
  expect,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from '@playwright/test'

export type { APIRequestContext, Locator, Page } from '@playwright/test'
export { expect }

const apiBaseURL = `http://127.0.0.1:${Number(process.env['PLAYWRIGHT_API_PORT'] ?? 3210)}`
export const E2E_API_BASE_URL = apiBaseURL
export const E2E_SCHEMA_HEADER = 'x-e2e-schema'
export const e2eSchemaForWorker = (workerIndex: number): string =>
  `gestion_rutas_e2e_w${workerIndex}`

export type E2eCredentials = {
  email: string
  password: string
}

/** Usuario no administrador sembrado por el servidor E2E para la regresión existente. */
export const E2E_DEFAULT_USER = {
  name: 'Conductor',
  email: 'conductor@example.test',
  password: process.env['E2E_AUTH_PASSWORD']?.trim() || 'clave-de-prueba',
} as const

/** Credenciales reales del servidor E2E; no existe ningún bypass de autenticación. */
export const E2E_AUTH_CREDENTIALS = {
  email: E2E_DEFAULT_USER.email,
  password: E2E_DEFAULT_USER.password,
} as const

/** Administrador verificado sembrado por el servidor E2E. */
export const E2E_ADMIN_USER = {
  name: 'Administrador',
  email: 'admin@example.test',
  password: 'clave-admin-prueba',
} as const

/** Cuenta pendiente de verificación sembrada por el servidor E2E. */
export const E2E_UNVERIFIED_USER = {
  name: 'Pendiente',
  email: 'pendiente@example.test',
  password: 'clave-pendiente',
} as const

export const SESSION_COOKIE_NAME = 'better-auth.session_token'

/** Inicia sesión por la API real y deja la cookie en el contexto de solicitudes. */
export async function loginViaApi(
  request: APIRequestContext,
  credentials: E2eCredentials = E2E_AUTH_CREDENTIALS,
): Promise<void> {
  const response = await request.post('/auth/login', {
    data: { email: credentials.email, password: credentials.password },
  })
  if (response.status() !== 200) {
    throw new Error(
      `E2E API login failed with status ${response.status()} for ${credentials.email}`,
    )
  }
}

/** Copia la cookie de sesión del contexto de solicitudes al contexto del navegador. */
export async function shareSessionCookie(
  request: APIRequestContext,
  context: BrowserContext,
): Promise<void> {
  const state = await request.storageState()
  const sessionCookie = state.cookies.find((cookie) => cookie.name === SESSION_COOKIE_NAME)
  if (sessionCookie === undefined) {
    throw new Error('E2E API login did not set the session cookie')
  }
  await context.clearCookies({ name: SESSION_COOKIE_NAME })
  await context.addCookies([
    {
      name: sessionCookie.name,
      value: sessionCookie.value,
      domain: 'localhost',
      path: sessionCookie.path,
      httpOnly: sessionCookie.httpOnly,
      secure: sessionCookie.secure,
      sameSite: sessionCookie.sameSite,
    },
  ])
}

/** Completa y envía el formulario real de `/login` con correo y contraseña. */
export async function submitLogin(
  page: Page,
  credentials: E2eCredentials = E2E_AUTH_CREDENTIALS,
): Promise<void> {
  await page.getByLabel('Correo', { exact: true }).fill(credentials.email)
  await page.getByLabel('Contraseña', { exact: true }).fill(credentials.password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
}

/** Abre `/login`, ingresa con credenciales reales y espera llegar a Inicio. */
export async function loginThroughUi(
  page: Page,
  credentials: E2eCredentials = E2E_AUTH_CREDENTIALS,
): Promise<void> {
  await page.goto('/login')
  await submitLogin(page, credentials)
  await expect(page).toHaveURL('/')
}

export type CapturedMail = {
  to: string
  subject: string
  text: string
  html?: string
  links: string[]
  sentAt: string
}

/** Lee la cola en memoria del mailer E2E para el esquema de este worker. */
export async function readCapturedMail(
  request: APIRequestContext,
  workerIndex: number,
): Promise<CapturedMail[]> {
  const response = await request.get(`${apiBaseURL}/__e2e/mail`, {
    headers: { [E2E_SCHEMA_HEADER]: e2eSchemaForWorker(workerIndex) },
  })
  if (response.status() !== 200) {
    throw new Error(`E2E API mailbox read failed with status ${response.status()}`)
  }
  const payload = (await response.json()) as { messages?: unknown }
  if (!Array.isArray(payload.messages)) {
    throw new Error('E2E API mailbox did not return a message list')
  }
  return payload.messages as CapturedMail[]
}

/** Extrae el token del enlace de correo (`/verificar-correo` o `/restablecer`). */
export function tokenFromMailLink(message: CapturedMail, expectedPath: string): string {
  const link = message.links.find((candidate) =>
    candidate.includes(`${expectedPath}?`),
  )
  if (link === undefined) {
    throw new Error(
      `Verification link ${expectedPath} was not found in mail to ${message.to}: ${message.text}`,
    )
  }
  const token = new URL(link).searchParams.get('token')
  if (token === null || token === '') {
    throw new Error(`Mail link for ${expectedPath} did not include a token: ${link}`)
  }
  return token
}

/**
 * Cada worker de Playwright usa su propio esquema temporal PostgreSQL. El servidor E2E elige el
 * esquema por header, así las pruebas de distintos workers pueden correr en paralelo sin borrarse
 * los datos entre sí.
 *
 * El endpoint de reinicio solo existe en el servidor E2E (`Backend/src/scripts/e2e-server.ts`) y
 * deja la tabla de fletes vacía, restaura los usuarios sembrados y limpia la cola de correos al
 * comienzo de cada prueba.
 *
 * Salvo que la prueba use `test.use({ autoLogin: false })` (las pruebas de autenticación), una
 * fixture automática inicia sesión con `POST /auth/login` usando las credenciales reales del
 * servidor E2E, deja la cookie en el contexto de solicitudes y la comparte con el navegador.
 */
export const test = base.extend<{
  autoLogin: boolean
  _resetApiData: void
  _authenticate: void
}>({
  autoLogin: [true, { option: true }],
  page: async ({ page }, use, testInfo) => {
    await page.setExtraHTTPHeaders({
      [E2E_SCHEMA_HEADER]: e2eSchemaForWorker(testInfo.workerIndex),
    })
    // `use` es el callback de fixtures de Playwright, no un hook de React.
    // oxlint-disable-next-line react/rules-of-hooks
    await use(page)
  },
  request: async ({ playwright, baseURL }, use, testInfo) => {
    const context = await playwright.request.newContext({
      ...(baseURL === undefined ? {} : { baseURL }),
      extraHTTPHeaders: {
        [E2E_SCHEMA_HEADER]: e2eSchemaForWorker(testInfo.workerIndex),
      },
    })
    try {
      // oxlint-disable-next-line react/rules-of-hooks
      await use(context)
    } finally {
      await context.dispose()
    }
  },
  _resetApiData: [
    async ({ request }, use, testInfo) => {
      const response = await request.post(`${apiBaseURL}/__e2e/reset`, {
        headers: { [E2E_SCHEMA_HEADER]: e2eSchemaForWorker(testInfo.workerIndex) },
      })
      if (response.status() !== 204) {
        throw new Error(`E2E API reset failed with status ${response.status()}`)
      }
      await use()
    },
    { auto: true },
  ],
  _authenticate: [
    async ({ autoLogin, request, context }, use) => {
      if (autoLogin) {
        await loginViaApi(request)
        await shareSessionCookie(request, context)
      }
      // oxlint-disable-next-line react/rules-of-hooks
      await use()
    },
    { auto: true },
  ],
})
