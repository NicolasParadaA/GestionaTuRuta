import { expect, test } from './fixtures'
import { openTripCard, seedApiTripsWithExpenses, seedTrip } from './support'

/**
 * P6a (CA3, primera mitad): abrir un flete guardado muestra el formulario con sus datos.
 *
 * El alta y el listado viven en la API desde la Historia 1, y el editor lee y actualiza el mismo
 * flete por la API desde la Historia 3. Las pruebas siembran el flete por la API cuando necesitan
 * abrir el editor por su ruta directa.
 *
 * El peso se guarda en kilos (28000) y se muestra en toneladas con dos decimales es-CL
 * («28,00 toneladas» en la fila y «28,00» en el campo del editor). Al teclear `28` toneladas,
 * el valor guardado en la API es el mismo: 28000 kilos.
 */

test('crear un flete lo muestra en Mis fletes con su enlace al editor por id', async ({ page }) => {
  await page.goto('/fletes/nuevo')

  await page.getByLabel('Fecha', { exact: true }).fill('2026-05-14')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByLabel('Producto', { exact: true }).fill('ca-24 Asfalto')
  await page.getByLabel('Toneladas', { exact: true }).fill('28')

  await page.getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)

  const trip = trips.first()
  await openTripCard(trip)
  await expect(trip).toContainText('Maipú → Rancagua')
  await expect(trip).toContainText('ca-24 Asfalto')
  await expect(trip).toContainText('28,00 toneladas')

  const open = trip.getByRole('link', { name: /^Abrir flete/ })
  await expect(open).toBeVisible()

  const href = (await open.getAttribute('href')) ?? ''
  expect(href, 'la fila enlaza al flete concreto por su id').toMatch(
    /^\/fletes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/editar$/,
  )
})

test('abrir un flete de la API muestra el formulario con sus datos guardados', async ({
  page,
  request,
}) => {
  const tripId = '11111111-1111-4111-8111-111111111111'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-05-14',
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'ca-24 Asfalto',
      weight: 28000,
    }),
  ])

  await page.goto(`/fletes/${tripId}/editar`)
  await expect(page).toHaveURL(`/fletes/${tripId}/editar`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')

  await expect(page.getByLabel('Fecha', { exact: true })).toHaveValue('2026-05-14')
  await expect(page.getByLabel('Origen', { exact: true })).toHaveValue('Maipú')
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('Rancagua')
  await expect(page.getByLabel('Producto', { exact: true })).toHaveValue('ca-24 Asfalto')
  await expect(page.getByLabel('Toneladas', { exact: true })).toHaveValue('28,00')
})

test('un id que no existe en la API muestra «No encontramos ese flete»', async ({ page }) => {
  await page.goto('/fletes/99999999-9999-4999-8999-999999999999/editar')

  await expect(
    page.getByRole('heading', { level: 1, name: 'No encontramos ese flete' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Editar flete' })).toHaveCount(0)
  await expect(page.getByLabel('Origen', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Volver a Mis fletes' })).toBeVisible()
})

test('si falla la carga del flete muestra un error de carga con reintento en vez de «no encontrado»', async ({
  page,
  request,
}) => {
  const tripId = 'flete-error-carga'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-05-14',
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'ca-24 Asfalto',
    }),
  ])
  let failTrip = true
  await page.route(`**/trips/${tripId}`, async (route) => {
    if (route.request().method() === 'GET' && failTrip) {
      failTrip = false
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'fallo simulado' } }),
      })
      return
    }
    await route.continue()
  })

  await page.goto(`/fletes/${tripId}/editar`)

  await expect(
    page.getByRole('heading', { level: 1, name: 'No pudimos cargar el flete' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'No encontramos ese flete' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Editar flete' })).toHaveCount(0)

  await page.getByRole('alert').getByRole('button', { name: 'Reintentar', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await expect(page.getByLabel('Origen', { exact: true })).toHaveValue('Maipú')
})

test('si falla la carga de gastos del editor muestra el error de carga y permite reintentar', async ({
  page,
  request,
}) => {
  const tripId = 'flete-error-gastos'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-05-14',
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'ca-24 Asfalto',
    }),
  ])
  let failExpenses = true
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'GET' && failExpenses) {
      failExpenses = false
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'fallo simulado' } }),
      })
      return
    }
    await route.continue()
  })

  await page.goto(`/fletes/${tripId}/editar`)

  await expect(
    page.getByRole('heading', { level: 1, name: 'No pudimos cargar el flete' }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'No encontramos ese flete' })).toHaveCount(0)

  await page.getByRole('alert').getByRole('button', { name: 'Reintentar', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('Rancagua')
})
