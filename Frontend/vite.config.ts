import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const apiProxyTarget = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3000'
const primeReactThemeImport = '@import "primereact/resources/themes/lara-light-blue/theme.css";'
const primeIconsImport = '@import "primeicons/primeicons.css";'
const primeReactThemePath = createRequire(import.meta.url).resolve(
  'primereact/resources/themes/lara-light-blue/theme.css',
)

/**
 * El tema de PrimeReact declara `@font-face` de Inter, que la app ya no usa porque `index.css`
 * fuerza Roboto en `:root`. Vite resuelve los `@import` de CSS con su propio lector, así que este
 * plugin (previo a `vite:css`) reemplaza solo ese import por el tema sin esos bloques: evita
 * emitir los woff2 de Inter y deja intactos los iconos de PrimeIcons y el resto del tema.
 * Si los anclajes esperados cambian, el build falla con un mensaje explícito en vez de perder el tema.
 */
const dropUnusedPrimeReactInterFonts = (): Plugin => {
  let themeWithoutInterFonts: string | null = null

  const themeCss = (): string => {
    const css = readFileSync(primeReactThemePath, 'utf8')
    const stripped = css.replace(
      /@font-face\s*\{[^}]*font-family:\s*["']Inter(?:\s+(?:var|variable))?["'][^}]*\}/gi,
      '',
    )
    if (/@font-face\s*\{[^}]*font-family:\s*["']Inter(?:\s+(?:var|variable))?["']/i.test(stripped)) {
      throw new Error(
        'PrimeReact theme still contains Inter @font-face rules after stripping; update dropUnusedPrimeReactInterFonts.',
      )
    }
    return (themeWithoutInterFonts ??= stripped)
  }

  return {
    name: 'drop-unused-primereact-inter-fonts',
    enforce: 'pre',
    transform(code, id) {
      const file = (id.split('?')[0] ?? '').replace(/\\/g, '/')
      if (!file.endsWith('/src/index.css')) return null
      if (!code.includes(primeReactThemeImport)) {
        throw new Error(
          `Expected ${primeReactThemeImport} in ${file} so the PrimeReact theme can be stripped of Inter fonts.`,
        )
      }
      if (!code.includes(primeIconsImport)) {
        throw new Error(
          `Expected ${primeIconsImport} in ${file} so PrimeIcons and the PrimeReact theme can be injected.`,
        )
      }
      const withoutThemeImport = code.replace(primeReactThemeImport, '')
      const transformed = withoutThemeImport.replace(
        primeIconsImport,
        `${primeIconsImport}\n\n${themeCss()}`,
      )
      if (transformed.includes(primeReactThemeImport)) {
        throw new Error(`PrimeReact theme transform did not apply cleanly to ${file}.`)
      }
      return {
        code: transformed,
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
      '/auth': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
      '/admin': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
      '/health': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
    },
  },
})
