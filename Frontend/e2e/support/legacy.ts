import type { Page } from '../fixtures'

/**
 * Reescribe las lecturas de fletes para simular una carga histórica con método de pago nulo.
 * La API actual no acepta crear ni guardar cargas con contenido y método nulo.
 */
export async function serveLegacyNullFuelMethod(
  page: Page,
  loadId: string,
): Promise<void> {
  const rewriteTrip = (value: unknown): unknown => {
    if (typeof value !== 'object' || value === null) return value
    const trip = value as Record<string, unknown>
    if (!Array.isArray(trip['fuelLoads'])) return value
    return {
      ...trip,
      fuelLoads: trip['fuelLoads'].map((raw) => {
        if (typeof raw !== 'object' || raw === null) return raw
        const load = raw as Record<string, unknown>
        return load['id'] === loadId ? { ...load, paymentMethod: null } : raw
      }),
    }
  }

  await page.route('**/trips', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue()
      return
    }
    const response = await route.fetch()
    const payload: unknown = await response.json()
    const rewritten = Array.isArray(payload) ? payload.map(rewriteTrip) : payload
    await route.fulfill({ response, json: rewritten })
  })

  await page.route('**/trips/*', async (route) => {
    if (route.request().method() !== 'GET' || route.request().url().includes('/fuel-loads/')) {
      await route.continue()
      return
    }
    const response = await route.fetch()
    await route.fulfill({ response, json: rewriteTrip(await response.json()) })
  })
}
