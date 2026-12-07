import { expect, test } from '@playwright/test'

/**
 * P6a (CA3, primera mitad): abrir un flete guardado muestra el formulario con sus datos.
 *
 * Recorrido completo por la interfaz: inicio → «Nuevo flete» → cinco campos → «Guardar avance»
 * → «Mis fletes» → abrir el flete desde su propia fila. No se escribe la URL a mano: la prueba
 * usa el enlace de la fila, que es la única forma de que el chofer llegue ahí. Tampoco se lee
 * `localStorage` ni se usan `data-testid`.
 *
 * La URL identifica ese flete concreto: se lee el `href` del enlace y se afirma su forma —el
 * `id` del flete, que es un UUID, y el verbo que dice qué se hace con él—, y después se afirma
 * que abrir el enlace lleva exactamente a esa dirección. Un enlace a «cualquier» flete no pasa.
 *
 * Los kilos se afirman como «28.000» y no como «28000»: el formulario los muestra igual que la
 * fila, con el punto de miles de es-CL, y `parseDecimal` los vuelve a leer como 28000, así que
 * el valor que el chofer ve es el mismo número que se guardó, sin cambiar de escala.
 *
 * Guardar la corrección es P6b: aquí no se afirma nada sobre el guardado, ni se toca el botón
 * de guardar.
 */
test('abrir un flete guardado muestra el formulario con los datos guardados', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()

  await page.getByLabel('Fecha', { exact: true }).fill('2026-05-14')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByLabel('Producto', { exact: true }).fill('ca-24 Asfalto')
  await page.getByLabel('Kilos (kg)', { exact: true }).fill('28000')

  await page.getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)

  const open = trips.first().getByRole('link', { name: /^Abrir flete/ })
  await expect(open).toBeVisible()

  const href = (await open.getAttribute('href')) ?? ''
  expect(href, 'la fila enlaza al flete concreto por su id').toMatch(
    /^\/fletes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/editar$/,
  )

  await open.click()
  await expect(page).toHaveURL(href)

  await expect(page.getByLabel('Fecha', { exact: true })).toHaveValue('2026-05-14')
  await expect(page.getByLabel('Origen', { exact: true })).toHaveValue('Maipú')
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('Rancagua')
  await expect(page.getByLabel('Producto', { exact: true })).toHaveValue('ca-24 Asfalto')
  await expect(page.getByLabel('Kilos (kg)', { exact: true })).toHaveValue('28.000')
})
