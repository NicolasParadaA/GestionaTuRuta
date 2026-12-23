import type { APIRequestContext } from '@playwright/test'

/**
 * Siembra fletes de prueba a través de la API real (proxy de Vite). El backend valida la entrada
 * y persiste el núcleo del flete junto con sus cargas de combustible (`fuelLoads`) y sus abonos
 * (`advances`).
 */
/** Soft-deletes a seeded trip through the API so it appears in the trash. */
export async function trashTripViaApi(
  request: APIRequestContext,
  id: string,
): Promise<void> {
  const response = await request.delete(`/trips/${encodeURIComponent(id)}`)
  if (response.status() !== 204) {
    throw new Error(`E2E API trip trash failed with status ${response.status()}`)
  }
}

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

    // `POST /trips` siempre crea el flete sin terminar: para sembrar uno terminado se usa el
    // endpoint de terminar, igual que la pantalla.
    if (trip['finished'] === true) {
      const id = trip['id']
      if (typeof id !== 'string') {
        throw new Error('E2E API finished trip seed requires a string id')
      }
      const finishResponse = await request.put(`/trips/${encodeURIComponent(id)}/finished`, {
        data: { finished: true },
      })
      if (finishResponse.status() !== 200) {
        throw new Error(
          `E2E API trip finish seed failed with status ${finishResponse.status()}`,
        )
      }
    }
  }
}
