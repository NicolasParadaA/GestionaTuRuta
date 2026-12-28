import { expect, test, type Page } from '../fixtures'
import { installClock, seedApiTripsWithExpenses, seedTrip } from '../support'

/**
 * T6 — shell del formulario Nuevo/Editar flete: comportamiento (S5, S6, S9, S10).
 *
 * Cubre la transición «Paso 1 de 4» → «Completado» al escribir contenido en las tres secciones,
 * las etiquetas y placeholders exactos de Datos del flete conservando el guardado, el badge
 * derivado y las pestañas activas al editar, y la conservación de los odómetros y el foco de la
 * fila activa al pasar a registros.
 *
 * El reloj se fija en diciembre de 2026 para que cualquier fecha o estado derivado sea estable.
 */

const main = (page: Page) => page.getByRole('main')

test('al escribir contenido en las tres secciones pasa de «Paso 1 de 4» a «Completado» y muestra Registros del flete', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  await main(page).getByRole('button', { name: '+ Carga', exact: true }).click()
  await main(page)
    .getByRole('group', { name: 'Carga 1', exact: true })
    .getByLabel('Litros', { exact: true })
    .fill('80')

  await expect(main(page).getByRole('heading', { name: 'Registros del flete' })).toBeVisible()
  await expect(main(page).getByText('Paso 1 de 4', { exact: true })).toBeVisible()

  // Con solo una sección con contenido, las otras dos siguen accesibles como tarjetas expandidas.
  const gasto = main(page).getByRole('group', { name: 'Gasto 1', exact: true })
  await gasto.getByLabel('Concepto del gasto', { exact: true }).fill('Peaje')
  await expect(main(page).getByText('Paso 1 de 4', { exact: true })).toBeVisible()

  const abono = main(page).getByRole('group', { name: 'Abono 1', exact: true })
  await abono.getByLabel('Concepto del abono', { exact: true }).fill('Abono')
  await expect(main(page).getByText('Completado', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Paso 1 de 4', { exact: true })).toHaveCount(0)

  for (const heading of ['Combustible y odómetro', 'Gastos del flete', 'Abonos']) {
    await expect(main(page).getByRole('heading', { level: 2, name: heading })).toBeVisible()
  }
})

test('Datos del flete muestra las etiquetas y placeholders exactos y conserva el guardado', async ({
  page,
}) => {
  await installClock(page)
  await page.goto('/fletes/nuevo')

  const expectedPlaceholders = [
    ['N.º de guía', 'Por completar'],
    ['Origen', 'Ej.: Maipú'],
    ['Destino', 'Por completar'],
    ['Producto', 'ca-24 Asfalto'],
    ['Toneladas', 'Por completar'],
    ['Observaciones', 'Descarga, regreso, próxima carga...'],
  ] as const

  for (const [label, placeholder] of expectedPlaceholders) {
    await expect(page.getByLabel(label, { exact: true })).toHaveAttribute('placeholder', placeholder)
  }

  for (const label of ['Fecha', 'Hora de salida', 'Hora de llegada']) {
    await expect(page.getByLabel(label, { exact: true })).toBeVisible()
  }

  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-15')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByLabel('Producto', { exact: true }).fill('ca-24 Asfalto')
  await page.getByLabel('Observaciones', { exact: true }).fill('Descarga en patio')
  await main(page).getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')
  const trip = page.getByRole('listitem').first()
  await expect(trip).toContainText('Maipú → Rancagua')
  await expect(trip).toContainText('ca-24 Asfalto')
  await expect(trip).toContainText('15-12-2026')
})

test('al editar el badge se deriva del flete y «Ver mis fletes» queda activa', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'en-ruta',
      date: '2026-12-15',
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'ca-24 Asfalto',
    }),
    seedTrip({
      id: 'completado',
      date: '2026-12-14',
      origin: 'Santiago',
      destination: 'Temuco',
      product: 'Áridos',
      arrival: '12:00',
    }),
  ])

  await page.goto('/fletes/en-ruta/editar')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await expect(main(page).getByText('En ruta', { exact: true })).toBeVisible()
  await expect(
    main(page).getByText('Escribe lo que tengas a mano. El resto puede esperar.', {
      exact: true,
    }),
  ).toHaveCount(0)

  const tabs = main(page).getByRole('navigation', { name: 'Navegación principal' })
  const newTab = tabs.getByRole('link', { name: 'Nuevo flete', exact: true })
  const listTab = tabs.getByRole('link', { name: 'Ver mis fletes', exact: true })
  await expect(listTab).toHaveAttribute('aria-current', 'page')
  await expect(listTab).toHaveClass(/bg-blue-600/)
  expect(await newTab.getAttribute('aria-current')).toBeNull()

  await page.goto('/fletes/completado/editar')
  await expect(main(page).getByText('Completado', { exact: true })).toBeVisible()
})

test('al pasar a registros se conservan los odómetros escritos y el foco de la fila activa', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  await main(page).getByRole('button', { name: '+ Carga' }).click()

  const startOdometer = page.getByLabel('Odómetro inicial (km)', { exact: true })
  const endOdometer = page.getByLabel('Odómetro final (km)', { exact: true })
  await startOdometer.fill('120000')
  await endOdometer.fill('120500')

  const loadOdometer = page.getByLabel('Odómetro carga (km)', { exact: true })
  await loadOdometer.click()
  await page.keyboard.type('120100', { delay: 20 })

  await expect(loadOdometer).toBeFocused()
  await expect(loadOdometer).toHaveValue('120100')
  await expect(startOdometer).toHaveValue('120000')
  await expect(endOdometer).toHaveValue('120500')

  await main(page).getByRole('button', { name: 'Guardar avance' }).first().click()
  await expect(page).toHaveURL('/fletes')

  // El alta se guarda en la API: la fila aparece en Mis fletes y los odómetros del núcleo y la
  // carga incompleta persisten allí (Historia 5).
  await expect(page.getByRole('listitem')).toHaveCount(1)
  const listed = await request.get('/trips')
  expect(listed.status()).toBe(200)
  const stored = (await listed.json()) as Array<{
    startOdometer: number | null
    endOdometer: number | null
    fuelLoads: readonly {
      odometer: number | null
      liters: number | null
      amount: number | null
      paymentMethod: string | null
    }[]
  }>
  expect(stored).toHaveLength(1)
  expect(stored[0]?.startOdometer).toBe(120000)
  expect(stored[0]?.endOdometer).toBe(120500)
  expect(stored[0]?.fuelLoads).toEqual([
    { id: expect.any(String), odometer: 120100, liters: null, amount: null, paymentMethod: null },
  ])
})
