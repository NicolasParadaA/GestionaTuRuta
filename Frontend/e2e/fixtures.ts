import { test as base, expect } from '@playwright/test'

export type { APIRequestContext, Locator, Page } from '@playwright/test'
export { expect }

const apiBaseURL = `http://127.0.0.1:${Number(process.env['PLAYWRIGHT_API_PORT'] ?? 3210)}`
export const E2E_SCHEMA_HEADER = 'x-e2e-schema'
export const e2eSchemaForWorker = (workerIndex: number): string =>
  `gestion_rutas_e2e_w${workerIndex}`

/**
 * Cada worker de Playwright usa su propio esquema temporal PostgreSQL. El servidor E2E elige el
 * esquema por header, así las pruebas de distintos workers pueden correr en paralelo sin borrarse
 * los datos entre sí.
 *
 * El endpoint de reinicio solo existe en el servidor E2E (`Backend/src/scripts/e2e-server.ts`) y
 * deja la tabla de fletes vacía al comienzo de cada prueba.
 */
export const test = base.extend<{ _resetApiData: void }>({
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
})
