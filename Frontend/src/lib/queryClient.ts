import { QueryClient } from '@tanstack/react-query'

/**
 * Caché compartida de la aplicación: los datos leídos de la API se reutilizan al navegar entre
 * pestañas durante un minuto, se conservan cinco minutos sin observadores y no reintentan solos
 * para mantener el comportamiento actual de las pantallas ante un error. No se relee la API solo
 * por recuperar el foco de la ventana: las mutaciones actualizan la caché y una lectura vencida se
 * refresca al volver a montar la pantalla.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 5 * 60_000,
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
})
