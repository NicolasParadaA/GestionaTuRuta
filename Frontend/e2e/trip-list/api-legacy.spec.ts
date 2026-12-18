import { expect, test, type Page } from '../fixtures'
import { mainRows, seedLegacyTrip, seedTrip, tripsStorageKey } from '../support'

/**
 * Historia 1 / T3 — «Mis fletes» lee los fletes de la API.
 *
 * Cubre que la lista muestra los fletes de la API y no lee fletes heredados de `localStorage`, y
 * que los datos viejos guardados en el navegador no aparecen ni reciben los fletes nuevos (AC3).
 */

/** La fila que contiene el texto indicado (recorrido, estado o dato visible). */
const rowWith = (page: Page, text: string) => mainRows(page).filter({ hasText: text })

test('Mis fletes muestra los fletes de la API y no lee fletes de localStorage', async ({
  page,
  request,
}) => {
  const created = await request.post('/trips', {
    data: {
      id: 'flete-api-semilla',
      updatedAt: new Date(2026, 5, 14, 9, 0, 0).toISOString(),
      date: '2026-06-14',
      guide: 'A-1001',
      origin: 'Bodega Norte',
      destination: 'Planta Sur',
      product: 'Áridos gruesos',
      weight: 12000,
      startOdometer: 100000,
      endOdometer: 100250,
      departure: '08:00',
      arrival: '10:30',
      notes: '',
    },
  })
  expect(created.status()).toBe(201)

  const legacyTrip = seedTrip({
    id: 'flete-local-heredado',
    origin: 'Origen Heredado Local',
    destination: 'Destino Heredado Local',
  })
  await page.addInitScript(
    ({
      tripsStorageKey: tripsKey,
      seededTrips,
    }: {
      tripsStorageKey: string
      seededTrips: readonly unknown[]
    }) => {
      window.localStorage.setItem(tripsKey, JSON.stringify(seededTrips))
    },
    { tripsStorageKey, seededTrips: [legacyTrip] },
  )

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  const apiRow = rowWith(page, 'Bodega Norte → Planta Sur')
  await expect(apiRow).toBeVisible()
  await expect(page.getByRole('main').getByText('Origen Heredado Local')).toHaveCount(0)
})

test('Datos de prueba viejos de fletes en localStorage no aparecen y los fletes nuevos no se guardan allí', async ({
  page,
}) => {
  const legacyTrip = seedTrip({
    id: 'flete-local-heredado',
    origin: 'Origen Heredado Local',
    destination: 'Destino Heredado Local',
  })
  const legacyPayload = JSON.stringify([legacyTrip])
  await seedLegacyTrip(page, legacyTrip)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  await expect(mainRows(page)).toHaveCount(0)
  await expect(
    page.getByRole('main').getByText('No hay fletes registrados', { exact: true }),
  ).toBeVisible()
  await expect(page.getByText('Origen Heredado Local')).toHaveCount(0)

  await page.getByRole('link', { name: 'Nuevo flete', exact: true }).last().click()
  await expect(page).toHaveURL('/fletes/nuevo')
  await page.getByLabel('Origen', { exact: true }).fill('Nuevo Origen API')
  await page.getByLabel('Destino', { exact: true }).fill('Nuevo Destino API')
  await page.getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')
  await expect(rowWith(page, 'Nuevo Origen API → Nuevo Destino API')).toBeVisible()
  const stored = await page.evaluate(
    (key: string) => window.localStorage.getItem(key),
    tripsStorageKey,
  )
  expect(stored).toBe(legacyPayload)
})
