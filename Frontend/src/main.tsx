import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './app/App.tsx'
import { clearLegacyBrowserData } from './shared/lib/legacyStorageCleanup'

const container = document.getElementById('root')

if (container === null) {
  throw new Error('No se encontró el contenedor #root en index.html')
}

clearLegacyBrowserData()

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

/**
 * El service worker es una mejora progresiva de producción: en dev/E2E no se registra para
 * mantener intacto el comportamiento de Vite, y si el navegador no lo soporta o falla el
 * registro la app sigue iniciando normalmente.
 */
function registerOfflineServiceWorker(): void {
  if (!import.meta.env.PROD) return
  if (!('serviceWorker' in navigator)) return

  const register = (): void => {
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  }

  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}

registerOfflineServiceWorker()
