import { test as base, expect, type APIRequestContext, type BrowserContext } from '@playwright/test'

export type { APIRequestContext, Locator, Page } from '@playwright/test'
export { expect }

const apiBaseURL = `http://127.0.0.1:${Number(process.env['PLAYWRIGHT_API_PORT'] ?? 3210)}`
export const E2E_SCHEMA_HEADER = 'x-e2e-schema'
export const e2eSchemaForWorker = (workerIndex: number): string =>
  `gestion_rutas_e2e_w${workerIndex}`

/** Credenciales reales del servidor E2E; no existe ningún bypass de autenticación. */
export const E2E_AUTH_CREDENTIALS = {
  username: process.env['AUTH_USERNAME']?.trim() || 'conductor',
  password: process.env['E2E_AUTH_PASSWORD']?.trim() || 'clave-de-prueba',
} as const

export const SESSION_COOKIE_NAME = 'gestion_rutas_session'

/** Inicia sesión por la API real y deja la cookie en el contexto de solicitudes. */
export async function loginViaApi(request: APIRequestContext): Promise<void> {
  const response = await request.post('/auth/login', {
    data: E2E_AUTH_CREDENTIALS,
  })
  if (response.status() !== 200) {
    throw new Error(`E2E API login failed with status ${response.status()}`)
  }
}

/** Copia la cookie de sesión del contexto de solicitudes al contexto del navegador. */
async function shareSessionCookie(
  request: APIRequestContext,
  context: BrowserContext,
): Promise<void> {
  const state = await request.storageState()
  const sessionCookie = state.cookies.find((cookie) => cookie.name === SESSION_COOKIE_NAME)
  if (sessionCookie === undefined) {
    throw new Error('E2E API login did not set the session cookie')
  }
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

/**
 * Cada worker de Playwright usa su propio esquema temporal PostgreSQL. El servidor E2E elige el
 * esquema por header, así las pruebas de distintos workers pueden correr en paralelo sin borrarse
 * los datos entre sí.
 *
 * El endpoint de reinicio solo existe en el servidor E2E (`Backend/src/scripts/e2e-server.ts`) y
 * deja la tabla de fletes vacía al comienzo de cada prueba.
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
