import { expect, test } from '@playwright/test'

/**
 * P1b (CA1): guardar un flete sin completar ningún campo lo deja disponible en «Mis fletes».
 *
 * Recorrido completo por la interfaz: inicio → «Nuevo flete» → «Guardar avance» → «Mis fletes».
 * No se lee `localStorage` ni se usan `data-testid`: el guardado se observa por su efecto
 * visible, un flete listado. El orden de los fletes (P4) y la recuperación al recargar (P3)
 * no se prueban aquí.
 */
test('guardar un flete vacío lo deja disponible en «Mis fletes»', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await page.getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)
  await expect(trips.first()).toBeVisible()
})
