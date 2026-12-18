import { expect, test } from './fixtures'
import { openTripEditor, saveTripAndReturnToList, seedLegacyTrip } from './support'

/**
 * P6b (CA3, segunda mitad): completar o corregir un flete guardado conserva sus otros datos
 * y los cambios siguen ahí después de recargar.
 *
 * Mientras la edición de fletes migra en la Historia 3, el editor sigue leyendo y actualizando el
 * almacén local: la lista «Mis fletes» ya lee solo la API (Historia 1) y un flete heredado no
 * aparece allí. Por eso la prueba parte de un flete heredado precargado en `localStorage`, entra
 * por la ruta directa del editor y comprueba la corrección reabriendo esa misma ruta tras guardar
 * y tras recargar, sin afirmar que la lista de la API refleje el cambio.
 *
 * Se guardan varios datos —fecha, guía, origen, destino, producto, kilos y observaciones— y se
 * cambia uno solo, porque CA3 tiene dos mitades: el dato corregido se ve, y **los datos que no se
 * tocaron siguen ahí**. Una edición que reemplace el flete con lo que el formulario alcanzó a
 * mostrar, o que lo reemplace por uno vacío, pierde la segunda mitad y falla aquí.
 *
 * Los kilos se afirman como «28.000» y no como «28000»: el campo los muestra en es-CL, con el
 * punto de miles del artboard. El número guardado es el mismo.
 */

/** Los datos con los que se guarda el flete y el que se corrige después. */
const saved = {
  date: '2026-05-14',
  guide: '4421',
  origin: 'Maipú',
  destination: 'Rancagua',
  product: 'ca-24 Asfalto',
  weight: '28000',
  notes: 'Descarga en patio, vuelvo el jueves',
} as const

/** El único campo que se cambia al editar. */
const correctedDestination = 'San Bernardo'

/**
 * El formulario del flete editado muestra el destino corregido y todo lo demás tal como se guardó.
 */
async function expectCorrectedTripForm(page: import('./fixtures').Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await expect(page.getByLabel('Fecha', { exact: true })).toHaveValue(saved.date)
  await expect(page.getByLabel('N.º de guía', { exact: true })).toHaveValue(saved.guide)
  await expect(page.getByLabel('Origen', { exact: true })).toHaveValue(saved.origin)
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue(correctedDestination)
  await expect(page.getByLabel('Producto', { exact: true })).toHaveValue(saved.product)
  await expect(page.getByLabel('Kilos (kg)', { exact: true })).toHaveValue('28.000')
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue(saved.notes)
}

test('corregir un flete guardado conserva sus otros datos, sin duplicarlo y tras recargar', async ({ page }) => {
  const legacyTripId = '22222222-2222-4222-8222-222222222222'
  await seedLegacyTrip(page, {
    id: legacyTripId,
    updatedAt: '',
    date: saved.date,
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
    expenses: [],
  })

  await openTripEditor(page, legacyTripId)

  // Se corrige un solo campo; el resto queda tal como llegó al formulario.
  await page.getByLabel('Destino', { exact: true }).fill(correctedDestination)
  await saveTripAndReturnToList(page)

  await openTripEditor(page, legacyTripId)
  await expectCorrectedTripForm(page)

  await page.reload()
  await expectCorrectedTripForm(page)
})
