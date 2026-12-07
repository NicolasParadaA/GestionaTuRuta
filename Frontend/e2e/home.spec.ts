import { expect, test } from '@playwright/test'

/**
 * P0: el inicio ofrece las dos acciones del flete.
 *
 * Los dos enlaces se buscan dentro de `<main>`: desde que existe la barra de navegación inferior,
 * el shell repite el nombre «Nuevo flete» en cada pantalla. Acotar la búsqueda mantiene la
 * afirmación sobre la acción principal del inicio, no sobre el destino de la barra.
 */
test('el inicio ofrece crear un flete nuevo o ver los existentes', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('¿Qué necesitas hacer?')

  const newTrip = page.getByRole('main').getByRole('link', { name: 'Nuevo flete' })
  await expect(newTrip).toBeVisible()
  await expect(newTrip).toHaveAttribute('href', '/fletes/nuevo')

  const tripList = page.getByRole('main').getByRole('link', { name: 'Ver mis fletes' })
  await expect(tripList).toBeVisible()
  await expect(tripList).toHaveAttribute('href', '/fletes')
})
