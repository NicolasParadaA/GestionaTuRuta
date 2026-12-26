import { QueryClient } from '@tanstack/react-query'

/**
 * Caché compartida de la aplicación: los datos leídos de la API se reutilizan al navegar entre
 * pestañas durante un minuto, se conservan cinco minutos sin observadores y no reintentan solos
 * para mantener el comportamiento actual de las pantallas ante un error. No se relee la API solo
 * por recuperar el foco de la ventana ni por volver la conexión: las mutaciones actualizan la
 * caché, una lectura vencida se refresca al volver a montar la pantalla y el reintento es
 * explícito con el botón «Reintentar».
 *
 * `networkMode: 'always'` deja que las lecturas y escrituras lleguen al `fetch` aunque el
 * navegador se reporte sin conexión, para clasificar el fallo como offline en vez de dejarlo
 * pausado; las mutaciones tampoco reintentan solas.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 5 * 60_000,
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      networkMode: 'always',
    },
    mutations: {
      retry: false,
      networkMode: 'always',
    },
  },
})
