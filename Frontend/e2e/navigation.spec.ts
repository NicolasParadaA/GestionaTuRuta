import { expect, test } from '@playwright/test'

/**
 * Shell: la barra superior de escritorio lleva a los destinos de la aplicación.
 *
 * La prueba recorre los destinos en orden inverso (lista → formulario → inicio) para que ningún
 * paso pueda pasar por venir «ya estando» en la ruta de destino.
 *
 * El nombre accesible de la barra se exige en la búsqueda (`name: 'Navegación principal'`): si el
 * `<nav>` pierde su rótulo, la prueba falla en vez de encontrar los enlaces por casualidad. Los
 * enlaces se buscan dentro de la barra, así que el «Nuevo flete» del inicio no cuenta como el de
 * la navegación.
 */
test('la barra de navegación lleva a los destinos', async ({ page }) => {
  await page.goto('/fletes')

  const nav = page.getByRole('navigation', { name: 'Navegación principal' })

  await nav.getByRole('link', { name: 'Nuevo flete' }).click()
  await expect(page).toHaveURL('/fletes/nuevo')

  await nav.getByRole('link', { name: 'Mis fletes' }).click()
  await expect(page).toHaveURL('/fletes')

  await nav.getByRole('link', { name: 'Inicio' }).click()
  await expect(page).toHaveURL('/')

  await nav.getByRole('link', { name: 'Gastos' }).click()
  await expect(page).toHaveURL('/gastos')
})
