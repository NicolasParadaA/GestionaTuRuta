import { expect, test, type APIRequestContext } from '../fixtures'
import { fuelLoadGroup, selectTripStep } from '../support'

/**
 * S7 — odómetros con miles es-CL en vivo.
 *
 * Cubre el agrupado de miles mientras se escribe en «Odómetro inicial (km)», «Odómetro final
 * (km)» y «Odómetro carga», la conservación del cursor, el pegado de valores ya agrupados, la
 * persistencia del número crudo y la vuelta a mostrar agrupado tras recargar. Los decimales,
 * negativos y textos inválidos se conservan tal como se teclearon en vez de reescribirse.
 */

type StoredTrip = {
  id: string
  startOdometer: number | null
  endOdometer: number | null
  fuelLoads: readonly {
    id: string
    odometer: number | null
  }[]
}

async function storedTrip(
  request: APIRequestContext,
  tripId: string,
): Promise<StoredTrip> {
  const response = await request.get(`/trips/${tripId}`)
  expect(response.status()).toBe(200)
  return (await response.json()) as StoredTrip
}

test('los odómetros inicial, final y de carga agrupan miles al escribir, conservan cursor y aceptan pegado agrupado', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes/nuevo')
  await selectTripStep(page, 'Combustible y odómetro')

  const start = page.getByLabel('Odómetro inicial (km)', { exact: true })
  await start.click()
  await page.keyboard.type('1200', { delay: 20 })
  await expect(start).toHaveValue('1.200')
  await expect(start).toBeFocused()
  expect(
    await start.evaluate((input) => (input as HTMLInputElement).selectionStart),
    'el cursor queda al final del número agrupado',
  ).toBe(5)
  await page.keyboard.type('00', { delay: 20 })
  await expect(start).toHaveValue('120.000')
  expect(
    await start.evaluate((input) => (input as HTMLInputElement).selectionStart),
  ).toBe(7)

  const end = page.getByLabel('Odómetro final (km)', { exact: true })
  await end.click()
  await page.keyboard.type('120500', { delay: 20 })
  await expect(end).toHaveValue('120.500')

  const load = fuelLoadGroup(page, 1)
  const loadOdometer = load.getByLabel('Odómetro carga (km)', { exact: true })
  await loadOdometer.click()
  await page.keyboard.type('120100', { delay: 20 })
  await expect(loadOdometer).toHaveValue('120.100')
  await expect(loadOdometer).toBeFocused()

  // Un valor agrupado pegado se acepta sin perder sus puntos de miles.
  await loadOdometer.fill('')
  await loadOdometer.click()
  await page.keyboard.insertText('120.100')
  await expect(loadOdometer).toHaveValue('120.100')

  await load.getByLabel('Fecha de carga', { exact: true }).fill('2026-12-14')
  await load.getByLabel('Número de guía', { exact: true }).fill('E2E-1')
  await load.getByLabel('Método de pago', { exact: true }).selectOption({ label: 'Efectivo' })
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const listed = (await (await request.get('/trips')).json()) as readonly { id: string }[]
  expect(listed).toHaveLength(1)
  const tripId = listed[0]?.id ?? ''
  const stored = await storedTrip(request, tripId)
  expect(stored.startOdometer).toBe(120000)
  expect(stored.endOdometer).toBe(120500)
  expect(stored.fuelLoads[0]?.odometer).toBe(120100)

  await page.goto(`/fletes/${tripId}/editar`)
  await selectTripStep(page, 'Combustible y odómetro')
  await expect(page.getByLabel('Odómetro inicial (km)', { exact: true })).toHaveValue('120.000')
  await expect(page.getByLabel('Odómetro final (km)', { exact: true })).toHaveValue('120.500')
  await expect(
    fuelLoadGroup(page, 1).getByLabel('Odómetro carga (km)', { exact: true }),
  ).toHaveValue('120.100')

  await page.reload()
  await selectTripStep(page, 'Combustible y odómetro')
  await expect(page.getByLabel('Odómetro inicial (km)', { exact: true })).toHaveValue('120.000')
  await expect(page.getByLabel('Odómetro final (km)', { exact: true })).toHaveValue('120.500')
  await expect(
    fuelLoadGroup(page, 1).getByLabel('Odómetro carga (km)', { exact: true }),
  ).toHaveValue('120.100')
})

test('los odómetros no reescriben decimales, negativos ni texto inválido y guardan el número crudo', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes/nuevo')
  await selectTripStep(page, 'Combustible y odómetro')

  const start = page.getByLabel('Odómetro inicial (km)', { exact: true })
  const end = page.getByLabel('Odómetro final (km)', { exact: true })
  const load = fuelLoadGroup(page, 1)
  const loadOdometer = load.getByLabel('Odómetro carga (km)', { exact: true })

  await start.fill('25,25')
  await expect(start).toHaveValue('25,25')
  await end.fill('-100')
  await expect(end).toHaveValue('-100')
  await loadOdometer.fill('abc')
  await expect(loadOdometer).toHaveValue('abc')
  await loadOdometer.fill('-50')
  await expect(loadOdometer).toHaveValue('-50')

  await end.fill('120,5')
  await expect(end).toHaveValue('120,5')
  await loadOdometer.fill('25,25')
  await expect(loadOdometer).toHaveValue('25,25')
  await load.getByLabel('Fecha de carga', { exact: true }).fill('2026-12-14')
  await load.getByLabel('Número de guía', { exact: true }).fill('E2E-1')
  await load.getByLabel('Método de pago', { exact: true }).selectOption({ label: 'Efectivo' })

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const listed = (await (await request.get('/trips')).json()) as readonly { id: string }[]
  expect(listed).toHaveLength(1)
  const tripId = listed[0]?.id ?? ''
  const stored = await storedTrip(request, tripId)
  expect(stored.startOdometer).toBe(25.25)
  expect(stored.endOdometer).toBe(120.5)
  expect(stored.fuelLoads[0]?.odometer).toBe(25.25)

  await page.goto(`/fletes/${tripId}/editar`)
  await selectTripStep(page, 'Combustible y odómetro')
  await expect(page.getByLabel('Odómetro inicial (km)', { exact: true })).toHaveValue('25,25')
  await expect(page.getByLabel('Odómetro final (km)', { exact: true })).toHaveValue('120,5')
  await expect(
    fuelLoadGroup(page, 1).getByLabel('Odómetro carga (km)', { exact: true }),
  ).toHaveValue('25,25')
})
