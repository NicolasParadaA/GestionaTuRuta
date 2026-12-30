import { expect, test } from './fixtures'
import { openTripCard } from './support'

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
 * Las toneladas se afirman como «28,00 toneladas» y no como «28»: el peso se guarda en kilos
 * (28000) y la fila lo muestra en toneladas con dos decimales es-CL antes y después de recargar.
 */
test('Crear un flete lo muestra en Mis fletes y sigue ahí tras recargar', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()

  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByLabel('Toneladas', { exact: true }).fill('28')

  await page.getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)

  const trip = trips.first()
  await expect(trip).toBeVisible()
  await openTripCard(trip)

  for (const value of ['Maipú', 'Rancagua', '28,00 toneladas']) {
    await expect(trip, `dato «${value}» antes de recargar`).toContainText(value)
  }

  await page.reload()

  await expect(page).toHaveURL('/fletes')
  await expect(trips).toHaveCount(1)
  await expect(trip).toBeVisible()
  await openTripCard(trip)

  for (const value of ['Maipú', 'Rancagua', '28,00 toneladas']) {
    await expect(trip, `dato «${value}» después de recargar`).toContainText(value)
  }
})

test('si el alta funciona pero fallan sus gastos, el reintento actualiza con un updatedAt nuevo', async ({
  page,
}) => {
  const attempts: Array<{ method: string; updatedAt: unknown }> = []
  let failExpenses = true

  await page.route('**/trips/*/expenses', async (route) => {
    if (route.request().method() === 'PUT' && failExpenses) {
      failExpenses = false
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'fallo simulado' } }),
      })
      return
    }
    await route.continue()
  })

  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    const isCreate = request.method() === 'POST' && path === '/trips'
    const isUpdate = request.method() === 'PUT' && /^\/trips\/[^/]+$/.test(path)
    if (!isCreate && !isUpdate) return
    attempts.push({
      method: request.method(),
      updatedAt: (request.postDataJSON() as { updatedAt?: unknown }).updatedAt,
    })
  })

  await page.goto('/fletes/nuevo')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByLabel('Toneladas', { exact: true }).fill('28')

  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()

  await expect(page).toHaveURL('/fletes/nuevo')
  await expect(page.getByRole('alert')).toContainText(
    'El flete quedó guardado, pero no pudimos guardar sus gastos. Inténtalo de nuevo.',
  )

  await page.waitForTimeout(20)
  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()

  await expect(page).toHaveURL('/fletes')
  expect(attempts.map((attempt) => attempt.method)).toEqual(['POST', 'PUT'])
  const [create, update] = attempts
  expect(create?.updatedAt).toBeTruthy()
  expect(update?.updatedAt).toBeTruthy()
  expect(update?.updatedAt).not.toBe(create?.updatedAt)
})
