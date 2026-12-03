import { expect, test } from '@playwright/test'

test('el inicio ofrece crear un flete nuevo o ver los existentes', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('¿Qué necesitas hacer?')

  const newTrip = page.getByRole('link', { name: 'Nuevo flete' })
  await expect(newTrip).toBeVisible()
  await expect(newTrip).toHaveAttribute('href', '/fletes/nuevo')

  const tripList = page.getByRole('link', { name: 'Ver mis fletes' })
  await expect(tripList).toBeVisible()
  await expect(tripList).toHaveAttribute('href', '/fletes')
})
