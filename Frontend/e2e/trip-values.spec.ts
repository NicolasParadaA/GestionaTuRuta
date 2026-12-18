import { expect, test } from './fixtures'

/**
 * P2 (CA1): guardar un flete a medio completar muestra en «Mis fletes» los datos ingresados.
 *
 * El recorrido completo Inicio → «Nuevo flete» → guardar → «Mis fletes» lo cubren
 * `trip-persist.spec.ts` y `trip-list.spec.ts`; esta prueba abre el formulario por su ruta para
 * verificar solo los datos parciales y el estado derivado de la fila. Se completa una parte del
 * formulario y el resto queda vacío, porque CA1 no exige llenarlo todo. Los campos se buscan por
 * su nombre accesible y la fila por su papel de elemento de lista: no se lee `localStorage` ni se
 * usan `data-testid`.
 *
 * Los kilos se afirman como «28.000» y no como «28000»: la fila escribe el peso en es-CL, con el
 * punto de miles del artboard. El valor que el chofer ve es el mismo número.
 */
test('guardar un flete a medio completar muestra los datos ingresados', async ({ page }) => {
  await page.goto('/fletes/nuevo')

  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByLabel('Producto', { exact: true }).fill('ca-24 Asfalto')
  await page.getByLabel('Kilos (kg)', { exact: true }).fill('28000')

  await page.getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)

  const trip = trips.first()
  await expect(trip).toBeVisible()

  for (const value of ['Maipú', 'Rancagua', 'ca-24 Asfalto', '28.000']) {
    await expect(trip, `dato «${value}»`).toContainText(value)
  }
  await expect(trip.getByText('En ruta', { exact: true })).toBeVisible()
  await expect(trip).toContainText('ca-24 Asfalto · 28.000 kg')

  for (const leaked of ['undefined', 'null', 'NaN']) {
    await expect(trip, `campo vacío filtrado como «${leaked}»`).not.toContainText(leaked)
  }
})
