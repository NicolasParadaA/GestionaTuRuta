import type { APIRequestContext } from '@playwright/test'

/**
 * Siembra fletes de prueba a través de la API real (proxy de Vite). El backend valida la entrada
 * y persiste el núcleo del flete junto con sus cargas de combustible (`fuelLoads`) y sus abonos
 * (`advances`).
 */
export async function seedTripsViaApi(
  request: APIRequestContext,
  trips: readonly Record<string, unknown>[],
): Promise<void> {
  for (const trip of trips) {
    const fuelLoads = Array.isArray(trip['fuelLoads']) ? trip['fuelLoads'] : []
    const advances = Array.isArray(trip['advances']) ? trip['advances'] : []
    const response = await request.post('/trips', {
      data: { ...trip, fuelLoads, advances },
    })
    if (response.status() !== 201) {
      throw new Error(`E2E API trip seed failed with status ${response.status()}`)
    }
  }
}
