import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { clearLegacyBrowserData } from './lib/legacyStorageCleanup'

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
