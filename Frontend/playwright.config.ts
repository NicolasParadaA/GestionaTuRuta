import { defineConfig } from '@playwright/test'

/**
 * Puerto propio de la suite, distinto del 5173 que usa `npm run dev` en cualquier otro proyecto
 * de la máquina.
 *
 * Con `reuseExistingServer: true`, un servidor ajeno vivo en 5173 se reutiliza en silencio y las
 * pruebas navegan a **otra aplicación**: pasó con `checklist-domino`, y el síntoma es un primer
 * clic que nunca encuentra nada, como si el código estuviera roto. `--strictPort` cierra el otro
 * lado del problema: si 5199 está ocupado, Vite falla en vez de correrse a 5200 y dejar la suite
 * esperando una URL donde no hay nada.
 */
const port = 5199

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
