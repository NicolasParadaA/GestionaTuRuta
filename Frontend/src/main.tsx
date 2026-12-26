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
