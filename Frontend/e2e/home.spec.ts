import { expect, test } from '@playwright/test'

/**
 * P0: el inicio ofrece crear un flete nuevo y revisar los fletes o los gastos.
 *
 * Los enlaces se buscan dentro de `<main>` para no confundirlos con los destinos de la barra
 * superior de escritorio; cada uno debe conservar su ruta y su nombre accesible.
 */
test('el inicio ofrece crear un flete nuevo o revisar fletes y gastos', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('¿Qué necesitas hacer?')

  const newTrip = page.getByRole('main').getByRole('link', { name: 'Nuevo flete' })
  await expect(newTrip).toBeVisible()
  await expect(newTrip).toHaveAttribute('href', '/fletes/nuevo')

  const tripList = page.getByRole('main').getByRole('link', { name: 'Ver mis fletes' })
  await expect(tripList).toBeVisible()
  await expect(tripList).toHaveAttribute('href', '/fletes')

  const expenses = page.getByRole('main').getByRole('link', { name: 'Ver mis gastos' })
  await expect(expenses).toBeVisible()
  await expect(expenses).toHaveAttribute('href', '/gastos')
})
