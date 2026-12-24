import { defineConfig } from '@playwright/test'
import { fileURLToPath } from 'node:url'

/**
 * Puerto propio de la suite, distinto del 5173 que usa `npm run dev` en cualquier otro proyecto
 * de la máquina.
 *
 * Con `reuseExistingServer: true`, un servidor ajeno vivo en el puerto esperado se reutiliza en
 * silencio y las pruebas navegan a **otra aplicación**: pasó con `checklist-domino`, y el síntoma
 * es un primer clic que nunca encuentra nada, como si el código estuviera roto. `--strictPort`
 * cierra el otro lado del problema: si el puerto está ocupado, Vite falla en vez de correrse a
 * otro y dejar la suite esperando una URL donde no hay nada.
 *
 * `PLAYWRIGHT_PORT` permite apuntar la suite al servidor que ya está corriendo, sea porque elegiste
 * otro puerto a mano o porque Vite se corrió solo al encontrar el suyo ocupado:
 *
 * ```bash
 * PLAYWRIGHT_PORT=5174 npm run test:e2e
 * ```
 *
 * Con un servidor vivo en ese puerto la suite lo reutiliza; si no hay ninguno, lo levanta ahí con
 * `--strictPort`.
 *
 * La API E2E corre en su propio puerto (`PLAYWRIGHT_API_PORT`, 3210 por defecto) con un esquema
 * temporal por worker (`gestion_rutas_e2e_w<N>`), y Vite proxea `/trips`, `/expenses` y `/auth`
 * hacia ella con `API_PROXY_TARGET`. `PLAYWRIGHT_WORKERS` permite fijar la cantidad de workers;
 * sin variable se usa el valor por defecto de Playwright.
 */
const port = Number(process.env['PLAYWRIGHT_PORT'] ?? 5199)
const apiPort = Number(process.env['PLAYWRIGHT_API_PORT'] ?? 3210)

const baseURL = `http://localhost:${port}`
const apiBaseURL = `http://127.0.0.1:${apiPort}`
const backendDir = fileURLToPath(new URL('../Backend', import.meta.url))

const osEnv = Object.fromEntries(
  Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
)

export default defineConfig({
  testDir: './e2e',
  // Cada worker usa su propio esquema E2E; la prueba se reinicia contra ese esquema con un header.
  ...(process.env['PLAYWRIGHT_WORKERS'] === undefined
    ? {}
    : { workers: Number(process.env['PLAYWRIGHT_WORKERS']) }),
  globalTeardown: './e2e/global-teardown.ts',
  // Las escrituras hacen dos transacciones contra el PostgreSQL remoto de Supabase; 5 s por defecto
  // vencen cuando el pooler responde lento bajo carga, aunque la operación termine bien. Cada
  // lectura protegida consulta además la sesión en PostgreSQL; el total de un flujo largo supera
  // el límite global de 30 s aunque cada expectativa individual siga dentro de 15 s.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    browserName: 'chromium',
  },
  webServer: [
    {
      command: 'npm run e2e:server',
      cwd: backendDir,
      url: `${apiBaseURL}/health`,
      reuseExistingServer: false,
      env: { ...osEnv, E2E_API_PORT: String(apiPort) },
    },
    {
      command: `npm run dev -- --port ${port} --strictPort --bypass-lock`,
      url: baseURL,
      reuseExistingServer: true,
      env: { ...osEnv, API_PROXY_TARGET: apiBaseURL },
    },
  ],
})
