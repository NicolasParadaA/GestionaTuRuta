import { expect, test } from './fixtures'
import { openTripCard } from './support'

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

  const trip = trips.first()
  await expect(trip).toContainText('Fecha por completar · Guía por completar')
  await expect(trip).toContainText('Origen por completar → Destino por completar')
  await expect(trip.getByText('En borrador', { exact: true })).toBeVisible()
  await openTripCard(trip)
  await expect(trip.getByRole('link', { name: 'Seguir editando', exact: true })).toBeVisible()
  await expect(trip.getByRole('link', { name: /^Abrir flete/ })).toHaveAccessibleName(
    'Abrir flete Origen por completar → Destino por completar',
  )
})
