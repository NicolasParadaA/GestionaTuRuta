import { expect, test } from '@playwright/test'

/**
 * Shell: la barra de navegación inferior del artboard aprobado
 * `design/trucker-notebook/06-material-mobile.html` lleva a los tres destinos de la aplicación.
 *
 * Sin ella, «Mis fletes» y «Nuevo flete» no se enlazan entre sí: desde la lista no hay forma de
 * llegar al formulario sin reescribir la URL a mano. La prueba recorre los tres destinos en el
 * orden inverso al del artboard (lista → formulario → inicio) para que ningún paso pueda pasar
 * por venir «ya estando» en la ruta de destino.
 *
 * El nombre accesible de la barra se exige en la búsqueda (`name: 'Navegación principal'`): si el
 * `<nav>` pierde su rótulo, la prueba falla en vez de encontrar los enlaces por casualidad. Los
 * enlaces se buscan dentro de la barra, así que el «Nuevo flete» del inicio no cuenta como el de
 * la navegación.
 */
test('la barra de navegación lleva a los tres destinos', async ({ page }) => {
  await page.goto('/fletes')

  const nav = page.getByRole('navigation', { name: 'Navegación principal' })

  await nav.getByRole('link', { name: 'Nuevo flete' }).click()
  await expect(page).toHaveURL('/fletes/nuevo')

  await nav.getByRole('link', { name: 'Mis fletes' }).click()
  await expect(page).toHaveURL('/fletes')

  await nav.getByRole('link', { name: 'Inicio' }).click()
  await expect(page).toHaveURL('/')
})
