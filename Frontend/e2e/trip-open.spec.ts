import { expect, test } from './fixtures'
import { seedLegacyTrip } from './support'

/**
 * P6a (CA3, primera mitad): abrir un flete guardado muestra el formulario con sus datos.
 *
 * La Historia 1 separó el alta y el listado a la API, mientras que el editor —`/fletes/:id/editar`—
 * sigue leyendo el almacén local hasta la Historia 3. Por eso la prueba tiene dos mitades honestas:
 *
 * 1. El alta recorre «Nuevo flete» → cinco campos → «Guardar avance» → «Mis fletes» (la
 *    navegación desde Inicio se cubre en `new-trip.spec.ts` y `trip-persist.spec.ts`) y afirma que
 *    el flete queda en la lista de la API con sus datos y que el enlace de la fila identifica ese
 *    flete concreto con su `id` UUID y el verbo que dice qué se hace con él. No se abre el enlace:
 *    la pantalla de edición todavía no lee la API.
 * 2. Abrir un flete guardado en el editor se prueba con un flete heredado precargado en
 *    `localStorage` y la ruta directa del editor, que es donde hoy vive esa pantalla. La prueba no
 *    finge que un alta nueva se haya guardado en `localStorage`.
 *
 * Los kilos se afirman como «28.000» y no como «28000»: el formulario los muestra igual que la
 * fila, con el punto de miles de es-CL, y `parseDecimal` los vuelve a leer como 28000, así que
 * el valor que el chofer ve es el mismo número que se guardó, sin cambiar de escala.
 */


test('crear un flete lo muestra en Mis fletes con su enlace al editor por id', async ({ page }) => {
  await page.goto('/fletes/nuevo')

  await page.getByLabel('Fecha', { exact: true }).fill('2026-05-14')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByLabel('Producto', { exact: true }).fill('ca-24 Asfalto')
  await page.getByLabel('Kilos (kg)', { exact: true }).fill('28000')

  await page.getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)

  const trip = trips.first()
  await expect(trip).toContainText('Maipú → Rancagua')
  await expect(trip).toContainText('ca-24 Asfalto')
  await expect(trip).toContainText('28.000 kg')

  const open = trip.getByRole('link', { name: /^Abrir flete/ })
  await expect(open).toBeVisible()

  const href = (await open.getAttribute('href')) ?? ''
  expect(href, 'la fila enlaza al flete concreto por su id').toMatch(
    /^\/fletes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/editar$/,
  )
})

test('abrir un flete del editor local muestra el formulario con los datos guardados', async ({
  page,
}) => {
  const legacyTripId = '11111111-1111-4111-8111-111111111111'
  await seedLegacyTrip(page, {
    id: legacyTripId,
    updatedAt: '',
    date: '2026-05-14',
    guide: '',
    origin: 'Maipú',
    destination: 'Rancagua',
    product: 'ca-24 Asfalto',
    weight: 28000,
    startOdometer: null,
    endOdometer: null,
    fuelLoads: [],
    departure: '',
    arrival: '',
    notes: '',
    advances: [],
    expenses: [],
  })

  await page.goto(`/fletes/${legacyTripId}/editar`)
  await expect(page).toHaveURL(`/fletes/${legacyTripId}/editar`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')

  await expect(page.getByLabel('Fecha', { exact: true })).toHaveValue('2026-05-14')
  await expect(page.getByLabel('Origen', { exact: true })).toHaveValue('Maipú')
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('Rancagua')
  await expect(page.getByLabel('Producto', { exact: true })).toHaveValue('ca-24 Asfalto')
  await expect(page.getByLabel('Kilos (kg)', { exact: true })).toHaveValue('28.000')
})
