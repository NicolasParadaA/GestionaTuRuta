import type { APIRequestContext } from '@playwright/test'

/** Fecha de carga válida y pasada para cargas sembradas sin fecha explícita. */
export const seedFuelDate = '2026-01-15'

/** Descripción de guía por defecto, única dentro de cada flete sembrado. */
export const seedFuelGuideFor = (index: number): string => `E2E-${index + 1}`

const isContentfulSeedFuelLoad = (load: Record<string, unknown>): boolean =>
  load['odometer'] != null ||
  load['liters'] != null ||
  load['amount'] != null ||
  (load['paymentMethod'] !== undefined && load['paymentMethod'] !== null) ||
  (typeof load['fuelDate'] === 'string' && load['fuelDate'].trim() !== '') ||
  (typeof load['fuelGuide'] === 'string' && load['fuelGuide'].trim() !== '') ||
  load['creditPaid'] === true ||
  (typeof load['creditPaidAt'] === 'string' && load['creditPaidAt'] !== '')

/**
 * Completa una carga sembrada con datos válidos para la API actual cuando la prueba no los indica.
 * Respeta `null` o `''` explícitos para construir casos de error a propósito.
 */
export function normalizeSeedFuelLoads(
  fuelLoads: readonly unknown[],
): Record<string, unknown>[] {
  return fuelLoads.map((raw, index) => {
    const load = (raw ?? {}) as Record<string, unknown>
    if (!isContentfulSeedFuelLoad(load)) return load
    return {
      ...load,
      paymentMethod:
        load['paymentMethod'] === undefined ? 'cash' : load['paymentMethod'],
      fuelDate: load['fuelDate'] === undefined ? seedFuelDate : load['fuelDate'],
      fuelGuide:
        load['fuelGuide'] === undefined
          ? seedFuelGuideFor(index)
          : load['fuelGuide'],
      creditPaid:
        load['creditPaid'] === undefined ? false : load['creditPaid'],
      creditPaidAt:
        load['creditPaidAt'] === undefined ? null : load['creditPaidAt'],
    }
  })
}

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
    const fuelLoads = normalizeSeedFuelLoads(
      Array.isArray(trip['fuelLoads']) ? trip['fuelLoads'] : [],
    )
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
