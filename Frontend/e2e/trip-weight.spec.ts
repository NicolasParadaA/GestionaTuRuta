import { expect, test, type Locator, type Page } from './fixtures'

/**
 * P1a/P2 (CA1): los kilos se escriben como los escribe un chofer chileno y se muestran como
 * los muestra el artboard.
 *
 * Dos cosas se prueban aquí, y las dos se observan sólo en la fila visible de «Mis fletes»:
 *
 * 1. La coma es el separador decimal. Un chofer escribe `2,5` para dos kilos y medio; si el
 *    control se traga la coma y concatena, el flete queda guardado con veinticinco kilos, que
 *    es corrupción silenciosa de un dato (§ CA1 «con la información ingresada»).
 * 2. Los miles se agrupan con punto, como en el artboard aprobado
 *    `design/trucker-notebook/06-material-mobile.html` («28.000 kg»).
 *
 * Se teclea con `pressSequentially` y no con `fill`, porque `fill` escribe el valor de una vez
 * y jamás reproduce lo que hace el teclado del teléfono: la prueba tiene que ver pasar la coma
 * por el control real. No se lee `localStorage` ni se usan `data-testid`: el peso se juzga por
 * el texto que el chofer ve.
 */

/**
 * Abre «Nuevo flete» por su ruta, teclea los kilos carácter a carácter, guarda y devuelve la
 * única fila de «Mis fletes».
 *
 * La navegación desde Inicio está cubierta por `new-trip.spec.ts` y `trip-persist.spec.ts`.
 * Origen y destino se completan sólo para que la fila sea inconfundible; el peso es lo único
 * que se juzga.
 */
async function saveTripWithTypedWeight(page: Page, typed: string) {
  await page.goto('/fletes/nuevo')

  await page.getByLabel('Origen', { exact: true }).fill('Quintero')
  await page.getByLabel('Destino', { exact: true }).fill('Santiago')
  await page.getByLabel('Kilos (kg)', { exact: true }).pressSequentially(typed)

  await page.getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)

  const trip = trips.first()
  await expect(trip).toBeVisible()
  return trip
}

/**
 * El peso de la fila, leído de su propia celda: la única del flete que termina en `kg`.
 *
 * Acotar la afirmación a la celda evita que un «2,5» de otro dato (una hora, una guía) haga
 * pasar la prueba sin que el peso esté bien.
 */
const weightOf = (trip: Locator): Locator => trip.getByText(/^[\d.,]+ kg$/)

test('los kilos tecleados con coma decimal se guardan como dos coma cinco', async ({ page }) => {
  const trip = await saveTripWithTypedWeight(page, '2,5')

  await expect(trip, 'peso del flete').toContainText('2,5')
  await expect(weightOf(trip), 'coma concatenada como veinticinco').not.toHaveText('25 kg')
  await expect(weightOf(trip), 'celda «Kilos»').toHaveText('2,5 kg')
})

test('los kilos de cinco cifras se muestran agrupados por miles', async ({ page }) => {
  const trip = await saveTripWithTypedWeight(page, '28000')

  await expect(trip, 'peso del flete').toContainText('28.000')
  await expect(trip, 'miles sin agrupar').not.toContainText('28000')
  await expect(weightOf(trip), 'celda «Kilos»').toHaveText('28.000 kg')
})

/**
 * Los miles tecleados con punto: el chofer copia lo que la propia aplicación le muestra.
 *
 * «Mis fletes» escribe `28.000 kg`, así que es lo que el chofer vuelve a teclear en el flete
 * siguiente. Si ese punto se leyera como coma decimal el flete quedaría en veintiocho kilos,
 * una milésima parte de la carga: el error más caro de todos porque la pantalla lo enseñó.
 *
 * La regla que se juzga aquí es la del idioma: un punto seguido de exactamente tres dígitos
 * separa miles, y cualquier otro punto separa decimales.
 */
test('los miles tecleados con punto son miles, no decimales', async ({ page }) => {
  const trip = await saveTripWithTypedWeight(page, '28.000')

  await expect(weightOf(trip), 'celda «Kilos»').toHaveText('28.000 kg')
  await expect(weightOf(trip), 'punto de miles leído como coma decimal').not.toHaveText('28 kg')
})

test('los miles de cuatro cifras tecleados con punto también son miles', async ({ page }) => {
  const trip = await saveTripWithTypedWeight(page, '2.500')

  await expect(weightOf(trip), 'celda «Kilos»').toHaveText('2.500 kg')
  await expect(weightOf(trip), 'punto de miles leído como coma decimal').not.toHaveText('2,5 kg')
})
