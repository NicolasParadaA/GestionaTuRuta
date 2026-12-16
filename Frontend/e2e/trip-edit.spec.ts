import { expect, test, type Page } from '@playwright/test'

/**
 * P6b (CA3, segunda mitad): completar o corregir un flete guardado conserva sus otros datos,
 * no crea un duplicado y los cambios siguen ahí después de recargar.
 *
 * Recorrido completo por la interfaz: inicio → «Nuevo flete» → siete campos → «Guardar avance»
 * → «Mis fletes» → abrir el flete desde su propia fila → cambiar **un solo** campo (Destino) →
 * «Guardar avance». Nunca se escribe la URL a mano ni se lee `localStorage`, y no se usan
 * `data-testid`: el formulario se busca por el nombre accesible de cada campo y el flete por su
 * papel de elemento de lista.
 *
 * Se guardan varios datos —fecha, guía, origen, destino, producto, kilos y observaciones— y se
 * cambia uno solo, porque CA3 tiene dos mitades: el dato corregido se ve, y **los datos que no se
 * tocaron siguen ahí**. Una edición que reemplace el flete con lo que el formulario alcanzó a
 * mostrar, o que lo reemplace por uno vacío, pierde la segunda mitad y falla aquí.
 *
 * Después de guardar se recarga el navegador y se vuelve a afirmar lo mismo: un flete, el dato
 * nuevo y los otros intactos, que es lo que CA2 le pide a un cambio de CA3.
 *
 * Los kilos se afirman como «28.000 kg» y no como «28000»: la fila escribe el peso en es-CL, con
 * el punto de miles del artboard. El número guardado es el mismo.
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
 * La lista tiene que mostrar un solo flete —el mismo, no un duplicado— con el destino corregido
 * y todo lo demás tal como se guardó.
 */
async function expectOneCorrectedTrip(page: Page): Promise<void> {
  const trips = page.getByRole('listitem')
  await expect(trips, 'editar no debe duplicar el flete').toHaveCount(1)

  const trip = trips.first()
  await expect(trip).toBeVisible()

  // La mitad corregida: el destino nuevo se lee y el viejo ya no.
  await expect(trip, 'el destino corregido').toContainText(`Maipú → ${correctedDestination}`)
  await expect(trip, 'el destino anterior').not.toContainText(saved.destination)

  // La mitad intacta: los datos que el formulario mostró y nadie tocó.
  for (const value of [
    `Guía ${saved.guide}`,
    '14-05-2026',
    saved.product,
    '28.000 kg',
  ]) {
    await expect(trip, `dato «${value}» sin tocar`).toContainText(value)
  }
}

test('corregir un flete guardado conserva sus otros datos, sin duplicarlo y tras recargar', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await expect(page).toHaveURL('/fletes/nuevo')

  await page.getByLabel('Fecha', { exact: true }).fill(saved.date)
  await page.getByLabel('N.º de guía', { exact: true }).fill(saved.guide)
  await page.getByLabel('Origen', { exact: true }).fill(saved.origin)
  await page.getByLabel('Destino', { exact: true }).fill(saved.destination)
  await page.getByLabel('Producto', { exact: true }).fill(saved.product)
  await page.getByLabel('Kilos (kg)', { exact: true }).fill(saved.weight)
  await page.getByLabel('Observaciones', { exact: true }).fill(saved.notes)

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  // El flete se abre por el enlace de su propia fila, como lo haría el chofer.
  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)
  await trips.first().getByRole('link', { name: /^Abrir flete/ }).click()

  // Se corrige un solo campo; el resto queda tal como llegó al formulario.
  await page.getByLabel('Destino', { exact: true }).fill(correctedDestination)
  await page.getByRole('button', { name: 'Guardar avance' }).click()

  // Guardar la corrección vuelve a la lista, con un solo flete: el mismo.
  await expect(page).toHaveURL('/fletes')
  await expectOneCorrectedTrip(page)

  await page.reload()

  await expect(page).toHaveURL('/fletes')
  await expectOneCorrectedTrip(page)

  // Las observaciones tampoco se tocaron: siguen guardadas al reabrir el flete.
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue(saved.notes)
})
