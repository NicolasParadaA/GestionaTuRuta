import { expect, test, type Page } from './fixtures'
import {
  openTripCard,
  openTripEditor,
  saveTripAndReturnToList,
  seedApiTripsWithExpenses,
} from './support'

/**
 * P6b (CA3, segunda mitad): completar o corregir un flete guardado conserva sus otros datos
 * y los cambios siguen ahí después de recargar y se ven en «Mis fletes».
 *
 * El flete se siembra por la API y se edita con el mismo formulario: guardar actualiza ese flete
 * por `PUT`, sin duplicarlo, y tanto la lista como el editor vuelven a leerlo desde la API.
 *
 * Se guardan varios datos —fecha, guía, origen, destino, producto, peso y observaciones— y se
 * cambia uno solo, porque CA3 tiene dos mitades: el dato corregido se ve, y **los datos que no se
 * tocaron siguen ahí**. Una edición que reemplace el flete con lo que el formulario alcanzó a
 * mostrar, o que lo reemplace por uno vacío, pierde la segunda mitad y falla aquí.
 *
 * El peso se guarda en kilos (28000) y el editor lo muestra en toneladas con dos decimales es-CL
 * («28,00»). El número guardado no cambia al corregir otro dato.
 */

/** Los datos con los que se guarda el flete y el que se corrige después. */
const saved = {
  date: '2026-05-14',
  guide: '4421',
  origin: 'Maipú',
  destination: 'Rancagua',
  product: 'ca-24 Asfalto',
  weight: '28',
  notes: 'Descarga en patio, vuelvo el jueves',
} as const

/** El único campo que se cambia al editar. */
const correctedDestination = 'San Bernardo'

/**
 * El formulario del flete editado muestra el destino corregido y todo lo demás tal como se guardó.
 */
async function expectCorrectedTripForm(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await expect(page.getByLabel('Fecha', { exact: true })).toHaveValue(saved.date)
  await expect(page.getByLabel('N.º de guía', { exact: true })).toHaveValue(saved.guide)
  await expect(page.getByLabel('Origen', { exact: true })).toHaveValue(saved.origin)
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue(correctedDestination)
  await expect(page.getByLabel('Producto', { exact: true })).toHaveValue(saved.product)
  await expect(page.getByLabel('Toneladas', { exact: true })).toHaveValue('28,00')
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue(saved.notes)
}

test('corregir un flete guardado conserva sus otros datos, sin duplicarlo y tras recargar', async ({
  page,
  request,
}) => {
  const tripId = '22222222-2222-4222-8222-222222222222'
  await seedApiTripsWithExpenses(page, request, [
    {
      id: tripId,
      finished: false,
      updatedAt: '',
      date: saved.date,
      deliveryDate: null,
      guide: saved.guide,
      origin: saved.origin,
      destination: saved.destination,
      product: saved.product,
      weight: 28000,
      startOdometer: null,
      endOdometer: null,
      fuelLoads: [],
      departure: '',
      arrival: '',
      notes: saved.notes,
      advances: [],
    },
  ])

  await openTripEditor(page, tripId)

  // Se corrige un solo campo; el resto queda tal como llegó al formulario.
  await page.getByLabel('Destino', { exact: true }).fill(correctedDestination)
  await saveTripAndReturnToList(page)

  // «Mis fletes» lee la API y muestra el flete corregido, una sola vez.
  const rows = page.getByRole('listitem')
  await expect(rows).toHaveCount(1)
  const row = rows.first()
  await expect(row).toContainText(`Maipú → ${correctedDestination}`)
  await openTripCard(row)
  await expect(row).toContainText(saved.product)

  // La API guardó el cambio en el mismo flete.
  const storedResponse = await request.get(`/trips/${tripId}`)
  expect(storedResponse.status()).toBe(200)
  const stored = (await storedResponse.json()) as {
    destination: string
    origin: string
    product: string
    weight: number
    notes: string
  }
  expect(stored.destination).toBe(correctedDestination)
  expect(stored.origin).toBe(saved.origin)
  expect(stored.product).toBe(saved.product)
  expect(stored.weight).toBe(28000)
  expect(stored.notes).toBe(saved.notes)

  // Recargar la lista conserva el flete corregido y reabrir el editor muestra todo.
  await page.reload()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await expect(page.getByRole('listitem').first()).toContainText(
    `Maipú → ${correctedDestination}`,
  )

  await openTripEditor(page, tripId)
  await expectCorrectedTripForm(page)

  await page.reload()
  await expectCorrectedTripForm(page)
})
