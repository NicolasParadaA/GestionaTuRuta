import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const apiProxyTarget = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3000'
const primeReactThemeImport = '@import "primereact/resources/themes/lara-light-blue/theme.css";'
const primeReactThemePath = createRequire(import.meta.url).resolve(
  'primereact/resources/themes/lara-light-blue/theme.css',
)

/**
 * El tema de PrimeReact declara `@font-face` de Inter, que la app ya no usa porque `index.css`
 * fuerza Roboto en `:root`. Vite resuelve los `@import` de CSS con su propio lector, así que este
 * plugin (previo a `vite:css`) reemplaza solo ese import por el tema sin esos dos bloques: evita
 * emitir los woff2 de Inter y deja intactos los iconos de PrimeIcons y el resto del tema.
 */
const dropUnusedPrimeReactInterFonts = (): Plugin => {
  let themeWithoutInterFonts: string | null = null

  const themeCss = (): string => {
    themeWithoutInterFonts ??= readFileSync(primeReactThemePath, 'utf8').replace(
      /@font-face\s*\{[^}]*font-family:\s*["']Inter var["'][^}]*\}/g,
      '',
    )
    return themeWithoutInterFonts
  }

  return {
    name: 'drop-unused-primereact-inter-fonts',
    enforce: 'pre',
    transform(code, id) {
      const file = (id.split('?')[0] ?? '').replace(/\\/g, '/')
      if (!file.endsWith('/src/index.css') || !code.includes(primeReactThemeImport)) return null
      return {
        code: code
          .replace(primeReactThemeImport, '')
          .replace(
            '@import "primeicons/primeicons.css";',
            `@import "primeicons/primeicons.css";\n\n${themeCss()}`,
          ),
        map: null,
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [dropUnusedPrimeReactInterFonts(), react(), tailwindcss()],
  build: {
    sourcemap: false,
  },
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
