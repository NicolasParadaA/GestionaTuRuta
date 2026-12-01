import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    // Alias de shadcn/ui: `@/lib/utils` → `src/lib/utils` (espejo de tsconfig.app.json)
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
})
