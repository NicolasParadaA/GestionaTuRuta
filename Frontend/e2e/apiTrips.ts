import type { APIRequestContext } from '@playwright/test'

/**
 * Siembra fletes de prueba a través de la API real (proxy de Vite). El backend valida la entrada
 * y persiste solo el núcleo del flete; las listas anidadas que todavía no viven en la base se
 * descartan en el servidor.
 */
export async function seedTripsViaApi(
  request: APIRequestContext,
  trips: readonly Record<string, unknown>[],
): Promise<void> {
  for (const trip of trips) {
    const response = await request.post('/trips', { data: trip })
    if (response.status() !== 201) {
      throw new Error(`E2E API trip seed failed with status ${response.status()}`)
    }
  }
}
