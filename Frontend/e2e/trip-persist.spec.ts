import { expect, test } from '@playwright/test'

/**
 * P3 (CA2): recargar la aplicación conserva los fletes guardados y sus datos.
 *
 * Recorrido completo por la interfaz: inicio → «Nuevo flete» → tres campos → «Guardar avance»
 * → «Mis fletes», y ahí una recarga real del navegador. Se completa solo una parte del
 * formulario y el resto queda vacío, porque CA2 habla de recuperar lo anotado, no de exigir el
 * formulario completo. Los campos se buscan por su nombre accesible y la fila por su papel de
 * elemento de lista: no se lee `localStorage` ni se usan `data-testid`.
 *
 * El orden por fecha (P4), el grupo «Fecha por completar» (P5) y la edición (P6) no se prueban
 * aquí.
 *
 * Los kilos se afirman como «28.000» y no como «28000»: la fila escribe el peso en es-CL, con el
 * punto de miles del artboard, antes y después de recargar. El número guardado es el mismo.
 */
test('recargar la aplicación conserva el flete guardado y sus datos', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()

  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByLabel('Kilos (kg)', { exact: true }).fill('28000')

  await page.getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)

  const trip = trips.first()
  await expect(trip).toBeVisible()

  for (const value of ['Maipú', 'Rancagua', '28.000']) {
    await expect(trip, `dato «${value}» antes de recargar`).toContainText(value)
  }

  await page.reload()

  await expect(page).toHaveURL('/fletes')
  await expect(trips).toHaveCount(1)
  await expect(trip).toBeVisible()

  for (const value of ['Maipú', 'Rancagua', '28.000']) {
    await expect(trip, `dato «${value}» después de recargar`).toContainText(value)
  }
})
