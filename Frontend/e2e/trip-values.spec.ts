import { expect, test } from '@playwright/test'

/**
 * P2 (CA1): guardar un flete a medio completar muestra en «Mis fletes» los datos ingresados.
 *
 * Recorrido completo por la interfaz: inicio → «Nuevo flete» → cuatro campos → «Guardar avance»
 * → «Mis fletes». Se completa solo una parte del formulario y el resto queda vacío, porque CA1
 * no exige llenarlo todo. Los campos se buscan por su nombre accesible y la fila por su papel de
 * elemento de lista: no se lee `localStorage` ni se usan `data-testid`.
 *
 * La recarga (P3), el orden por fecha (P4), el grupo «Fecha por completar» (P5) y la edición
 * (P6) no se prueban aquí.
 *
 * Los kilos se afirman como «28.000» y no como «28000»: la fila escribe el peso en es-CL, con
 * el punto de miles del artboard. El valor que el chofer ve es el mismo número.
 */
test('guardar un flete a medio completar muestra los datos ingresados', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()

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

/**
 * Preservar P1b: el cambio de la fila no puede hacer desaparecer el flete vacío.
 *
 * Un flete guardado sin ningún dato sigue ocupando una sola fila visible, la misma que P1b
 * exigía. Nada más se afirma aquí: los datos vacíos, el orden y la recarga son de otras pruebas.
 */
test('un flete guardado sin datos sigue ocupando una sola fila visible', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await page.getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)
  await expect(trips.first()).toBeVisible()
})
