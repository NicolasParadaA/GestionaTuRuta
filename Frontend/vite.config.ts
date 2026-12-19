import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const apiProxyTarget = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/trips': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
      '/expenses': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
    },
  },
})
