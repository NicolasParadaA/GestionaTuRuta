import { expect, test, type APIRequestContext, type Locator, type Page } from './fixtures'
import { openTripCard, seedApiTripsWithExpenses, seedTrip } from './support'

/**
 * S3: el peso se edita en toneladas y se muestra siempre en toneladas con dos decimales es-CL.
 *
 * El dominio y la API siguen guardando kilos (`toneladas * 1000`). La lista, el editor y la
 * papelera muestran el peso como `25,25 toneladas`, con miles es-CL cuando corresponde. Si el
 * campo no se toca al editar otro dato, el valor crudo guardado se conserva intacto aunque la
 * pantalla lo redondee a dos decimales.
 */

/**
 * Abre «Nuevo flete» por su ruta, teclea las toneladas carácter a carácter, guarda y devuelve la
 * única fila de «Mis fletes». El tecleo real importa para ver pasar la coma por el control.
 */
async function saveTripWithTypedWeight(page: Page, typed: string): Promise<Locator> {
  await page.goto('/fletes/nuevo')

  await page.getByLabel('Origen', { exact: true }).fill('Quintero')
  await page.getByLabel('Destino', { exact: true }).fill('Santiago')
  await page.getByLabel('Toneladas', { exact: true }).pressSequentially(typed)

  await page.getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)

  const trip = trips.first()
  await expect(trip).toBeVisible()
  await openTripCard(trip)
  return trip
}

/** El peso visible de la fila: la única celda del flete que termina en `toneladas`. */
const weightOf = (trip: Locator): Locator => trip.getByText(/^[\d.,]+ toneladas$/)

/** El peso crudo que la API guardó para el único flete de la prueba. */
async function storedWeight(request: APIRequestContext): Promise<number | null> {
  const listed = await request.get('/trips')
  expect(listed.status()).toBe(200)
  const trips = (await listed.json()) as { weight: number | null }[]
  expect(trips).toHaveLength(1)
  return trips[0]?.weight ?? null
}

test('las toneladas con coma decimal se convierten a kilos y se muestran con dos decimales', async ({
  page,
  request,
}) => {
  const trip = await saveTripWithTypedWeight(page, '25,25')

  await expect(weightOf(trip), 'celda «Toneladas»').toHaveText('25,25 toneladas')
  expect(await storedWeight(request)).toBe(25250)
})

test('un decimal corto se completa a dos decimales y no concatena la cifra', async ({
  page,
  request,
}) => {
  const trip = await saveTripWithTypedWeight(page, '2,5')

  await expect(weightOf(trip), 'coma concatenada como veinticinco').not.toHaveText('25,00 toneladas')
  await expect(weightOf(trip), 'celda «Toneladas»').toHaveText('2,50 toneladas')
  expect(await storedWeight(request)).toBe(2500)
})

test('las toneladas grandes se muestran con separador de miles es-CL', async ({ page, request }) => {
  const trip = await saveTripWithTypedWeight(page, '1234,5')

  await expect(weightOf(trip), 'celda «Toneladas»').toHaveText('1.234,50 toneladas')
  expect(await storedWeight(request)).toBe(1234500)
})

/**
 * Los miles tecleados con punto: la regla es-CL de `parseDecimal` ya los lee como miles, y la
 * conversión a toneladas debe mantener esa lectura en vez de tratarlos como decimales.
 */
test('los miles tecleados con punto en toneladas son miles, no decimales', async ({
  page,
  request,
}) => {
  const trip = await saveTripWithTypedWeight(page, '1.250')

  await expect(weightOf(trip), 'punto de miles leído como coma decimal').not.toHaveText(
    '1,25 toneladas',
  )
  await expect(weightOf(trip), 'celda «Toneladas»').toHaveText('1.250,00 toneladas')
  expect(await storedWeight(request)).toBe(1250000)
})

test('editar otro dato preserva el peso crudo guardado aunque la pantalla lo muestre redondeado', async ({
  page,
  request,
}) => {
  const tripId = 'flete-peso-crudo'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-05-14',
      origin: 'Quintero',
      destination: 'Santiago',
      product: 'ca-24 Asfalto',
      weight: 28125,
    }),
  ])

  await page.goto(`/fletes/${tripId}/editar`)
  await expect(page.getByLabel('Toneladas', { exact: true })).toHaveValue('28,13')

  await page.getByLabel('Destino', { exact: true }).fill('San Antonio')
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const row = page.getByRole('listitem').first()
  await openTripCard(row)
  await expect(row).toContainText('28,13 toneladas')

  const storedResponse = await request.get(`/trips/${tripId}`)
  expect(storedResponse.status()).toBe(200)
  const stored = (await storedResponse.json()) as { weight: number }
  expect(stored.weight, 'el peso crudo no se redondeó al guardar').toBe(28125)
})

test('rechazar un peso negativo o inválido sin guardar y conservar el valor anterior', async ({
  page,
  request,
}) => {
  const trip = seedTrip({
    id: 'flete-peso-invalido',
    date: '2026-05-14',
    destination: 'Rancagua',
    weight: 25250,
  })
  await seedApiTripsWithExpenses(page, request, [trip])

  await page.goto(`/fletes/${trip.id}/editar`)
  const input = page.getByLabel('Toneladas', { exact: true })
  await expect(input).toHaveValue('25,25')

  await input.fill('-2')
  await expect(page.getByText('El peso no puede ser negativo.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL(`/fletes/${trip.id}/editar`)

  const afterNegative = await request.get(`/trips/${trip.id}`)
  expect(((await afterNegative.json()) as { weight: number }).weight).toBe(25250)

  await input.fill('abc')
  await expect(
    page.getByText('Escribe el peso como un número, por ejemplo 25,25.', { exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL(`/fletes/${trip.id}/editar`)
  const afterInvalid = await request.get(`/trips/${trip.id}`)
  expect(((await afterInvalid.json()) as { weight: number }).weight).toBe(25250)

  await input.fill('30,5')
  await expect(page.getByText('El peso no puede ser negativo.', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const storedResponse = await request.get(`/trips/${trip.id}`)
  expect(((await storedResponse.json()) as { weight: number }).weight).toBe(30500)
  const updatedRow = page.getByRole('listitem').first()
  await openTripCard(updatedRow)
  await expect(updatedRow).toContainText('30,50 toneladas')
})
