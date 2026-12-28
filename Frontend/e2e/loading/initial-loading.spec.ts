import { expect, test } from '../fixtures'
import {
  installClock,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
  selectTripTab,
} from '../support'
import { deferredGate } from './gates'

/**
 * T1 (S1, S2, S5): las pantallas que leen de la API muestran un indicador de carga mientras la
 * solicitud está en vuelo y no adelantan estados vacíos ni contadores en cero.
 */

test('Inicio muestra el indicador de carga y no adelanta contadores en cero', async ({ page }) => {
  const gate = deferredGate()
  await page.route('**/trips', async (route) => {
    if (route.request().method() === 'GET') await gate.promise
    await route.continue()
  })
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'GET') await gate.promise
    await route.continue()
  })
  await installClock(page)
  await page.setViewportSize({ width: 390, height: 844 })

  await page.goto('/')

  const loading = page.getByRole('status').filter({ hasText: 'Cargando inicio' })
  await expect(loading).toBeVisible()
  await expect(loading).toHaveAttribute('aria-busy', 'true')
  await expect(page.getByRole('main').getByText(/0 fletes registrados/)).toHaveCount(0)
  await expect(page.getByRole('main').getByText(/Combustible y peajes · \$0/)).toHaveCount(0)

  gate.release()
  await expect(loading).toHaveCount(0)
  await expect(
    page.getByRole('main').getByText('0 fletes registrados · 0 en borrador', { exact: true }),
  ).toBeVisible()
})

test('Mis fletes muestra el indicador de carga y no adelanta el estado vacío ni cero registros', async ({
  page,
}) => {
  const gate = deferredGate()
  await page.route('**/trips', async (route) => {
    if (route.request().method() === 'GET') await gate.promise
    await route.continue()
  })
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'GET') await gate.promise
    await route.continue()
  })
  await page.setViewportSize({ width: 390, height: 844 })

  await page.goto('/fletes')

  const loading = page.getByRole('status').filter({ hasText: 'Cargando fletes' })
  await expect(loading).toBeVisible()
  await expect(page.getByRole('main').getByText('No hay fletes registrados')).toHaveCount(0)
  await expect(page.getByText(/0 registros/)).toHaveCount(0)

  gate.release()
  await expect(loading).toHaveCount(0)
  await expect(page.getByRole('main').getByText('No hay fletes registrados')).toBeVisible()
})

test('Mis gastos muestra el indicador de carga y no adelanta el estado vacío ni el resumen en cero', async ({
  page,
}) => {
  const gate = deferredGate()
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'GET') await gate.promise
    await route.continue()
  })
  await page.route('**/trips', async (route) => {
    if (route.request().method() === 'GET') await gate.promise
    await route.continue()
  })

  await page.goto('/gastos')

  const loading = page.getByRole('status').filter({ hasText: 'Cargando gastos' })
  await expect(loading).toBeVisible()
  await expect(
    page.getByRole('main').getByText(/Todavía no hay gastos guardados/),
  ).toHaveCount(0)
  await expect(page.getByRole('main').getByText(/0 registros/)).toHaveCount(0)
  await expect(page.getByRole('main').getByText('$0', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('complementary', { name: 'Resumen mensual' })).toHaveCount(0)

  gate.release()
  await expect(loading).toHaveCount(0)
  await expect(
    page.getByRole('main').getByText(/Todavía no hay gastos guardados/),
  ).toBeVisible()
})

test('abrir un flete guardado muestra el indicador de carga hasta que llegan el flete y sus gastos', async ({
  page,
  request,
}) => {
  const tripId = 'flete-carga-inicial'
  await seedApiTripsWithExpenses(
    page,
    request,
    [seedTrip({ id: tripId, date: '2026-06-14', origin: 'Maipú', destination: 'Rancagua' })],
    [
      seedExpense({
        id: 'gasto-carga-inicial',
        tripId,
        date: '2026-06-14',
        concept: 'Peaje',
        amount: 4000,
        category: 'toll',
      }),
    ],
  )
  const gate = deferredGate()
  await page.route(`**/trips/${tripId}`, async (route) => {
    if (route.request().method() === 'GET') await gate.promise
    await route.continue()
  })
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'GET') await gate.promise
    await route.continue()
  })

  await page.goto(`/fletes/${tripId}/editar`)

  const loading = page.getByRole('status').filter({ hasText: 'Cargando flete' })
  await expect(loading).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Editar flete' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'No encontramos ese flete' })).toHaveCount(0)

  gate.release()
  await expect(loading).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await expect(page.getByLabel('Origen', { exact: true })).toHaveValue('Maipú')
  await selectTripTab(page, 'Gastos del flete')
  await expect(page.getByRole('group', { name: 'Gasto 1' })).toBeVisible()
})

test('un id inexistente muestra el indicador de carga y luego el aviso de flete no encontrado', async ({
  page,
}) => {
  const missingId = '90909090-9090-4090-8090-909090909090'
  const gate = deferredGate()
  await page.route(`**/trips/${missingId}`, async (route) => {
    if (route.request().method() === 'GET') await gate.promise
    await route.continue()
  })
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'GET') await gate.promise
    await route.continue()
  })

  await page.goto(`/fletes/${missingId}/editar`)

  const loading = page.getByRole('status').filter({ hasText: 'Cargando flete' })
  await expect(loading).toBeVisible()
  await expect(page.getByRole('heading', { name: 'No encontramos ese flete' })).toHaveCount(0)

  gate.release()
  await expect(loading).toHaveCount(0)
  await expect(
    page.getByRole('heading', { level: 1, name: 'No encontramos ese flete' }),
  ).toBeVisible()
})
