import { expect, test, type Page } from '../fixtures'
import {
  installClock,
  openTripCard,
  seedApiTripsWithExpenses,
  seedTrip,
  selectTripStep,
} from '../support'

/**
 * T6 — shell del formulario Nuevo/Editar flete: comportamiento (S5, S6, S9, S10; S1).
 *
 * Cubre la transición a «Completado» al escribir contenido en las tres secciones de registros,
 * las etiquetas y placeholders exactos de Datos del flete conservando el guardado, el badge
 * derivado sin enlaces de fletes en la navegación al editar, y la conservación de los odómetros
 * y el foco de la fila activa al pasar a registros.
 *
 * El reloj se fija en diciembre de 2026 para que cualquier fecha o estado derivado sea estable.
 */

const main = (page: Page) => page.getByRole('main')

test('al escribir contenido en las tres secciones de registros Datos del flete pasa a «Completado»', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  await selectTripStep(page, 'Combustible y odómetro')
  await main(page)
    .getByRole('group', { name: 'Carga 1', exact: true })
    .getByLabel('Litros', { exact: true })
    .fill('80')

  await selectTripStep(page, 'Gastos del flete')
  const gasto = main(page).getByRole('group', { name: 'Gasto 1', exact: true })
  await gasto.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Peajes' })
  await gasto.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')

  await selectTripStep(page, 'Abonos del flete')
  const abono = main(page).getByRole('group', { name: 'Abono 1', exact: true })
  await abono
    .getByLabel('Categoría del abono', { exact: true })
    .selectOption({ label: 'Otros' })
  await abono.getByLabel('Descripción del abono Otros', { exact: true }).fill('Abono')

  await selectTripStep(page, 'Datos del flete')
  await expect(main(page).getByText('Completado', { exact: true })).toBeVisible()
  // El indicador del slider sigue mostrando el paso actual; «Completado» vive en Datos.
  await expect(main(page).getByText('Paso 1 de 4', { exact: true })).toHaveCount(1)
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
  await openTripCard(trip)
  await expect(trip).toContainText('ca-24 Asfalto')
  await expect(trip).toContainText('15-12-2026')
})

test('al editar el badge se deriva del flete, no hay enlaces de fletes en la navegación y queda el volver', async ({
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
      deliveryDate: '2026-12-15',
      freightValue: 1000000,
      origin: 'Santiago',
      destination: 'Temuco',
      product: 'Áridos',
      arrival: '12:00',
      finished: true,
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

  await expect(page.getByRole('link', { name: 'Nuevo flete', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Ver mis fletes', exact: true })).toHaveCount(0)
  await expect(main(page).getByRole('navigation')).toHaveCount(0)
  await expect(main(page).getByRole('button', { name: 'Volver atrás' })).toBeVisible()

  await page.goto('/fletes/completado/editar')
  await expect(main(page).getByText('Completado', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Terminado', { exact: true })).toBeVisible()
})

test('al pasar a Combustible se conservan los odómetros escritos y el foco de la fila activa', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  await selectTripStep(page, 'Combustible y odómetro')

  const startOdometer = page.getByLabel('Odómetro inicial (km)', { exact: true })
  const endOdometer = page.getByLabel('Odómetro final (km)', { exact: true })
  await startOdometer.fill('120000')
  await endOdometer.fill('120500')

  const loadOdometer = page.getByLabel('Odómetro carga (km)', { exact: true })
  await loadOdometer.click()
  await page.keyboard.type('120100', { delay: 20 })

  await expect(loadOdometer).toBeFocused()
  await expect(loadOdometer).toHaveValue('120.100')
  await expect(startOdometer).toHaveValue('120.000')
  await expect(endOdometer).toHaveValue('120.500')

  const load = page.getByRole('group', { name: 'Carga 1', exact: true })
  await load.getByLabel('Fecha de carga', { exact: true }).fill('2026-12-14')
  await load.getByLabel('Número de guía', { exact: true }).fill('E2E-1')
  await load.getByLabel('Método de pago', { exact: true }).selectOption({ label: 'Efectivo' })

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
      fuelDate: string | null
      fuelGuide: string | null
      creditPaid: boolean
      creditPaidAt: string | null
    }[]
  }>
  expect(stored).toHaveLength(1)
  expect(stored[0]?.startOdometer).toBe(120000)
  expect(stored[0]?.endOdometer).toBe(120500)
  expect(stored[0]?.fuelLoads).toEqual([
    {
      id: expect.any(String),
      odometer: 120100,
      liters: null,
      amount: null,
      paymentMethod: 'cash',
      fuelDate: '2026-12-14',
      fuelGuide: 'E2E-1',
      creditPaid: false,
      creditPaidAt: null,
    },
  ])
})
