import { defineConfig } from '@playwright/test'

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
 */
const port = Number(process.env['PLAYWRIGHT_PORT'] ?? 5199)

const baseURL = `http://localhost:${port}`

export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL,
    browserName: 'chromium',
  },
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: true,
  },
})
