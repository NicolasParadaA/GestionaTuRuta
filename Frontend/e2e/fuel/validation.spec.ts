import { expect, test } from '../fixtures'
import {
  fuelLoadGroup,
  seedApiTripsWithExpenses,
  seedFuelDate,
  seedTrip,
  selectTripTab,
} from '../support'

/** Un viaje de 600 km con una sola carga completa de 300 L: 2,00 km/L. */
const tripWithOneCompleteFuel = seedTrip({
  id: 'flete-rendimiento-completo',
  date: '2026-05-14',
  destination: 'Rancagua',
  startOdometer: 120000,
  endOdometer: 120600,
  fuelLoads: [{ id: 'carga-completa-1', odometer: 120100, liters: 300, amount: 280000 }],
})

/** Un viaje de 600 km con una carga completa que anotó 0 L: los litros suman cero. */
const tripWithZeroLiters = seedTrip({
  id: 'flete-cero-litros',
  date: '2026-05-14',
  destination: 'Rancagua',
  startOdometer: 120000,
  endOdometer: 120600,
  fuelLoads: [{ id: 'carga-cero-litros', odometer: 120100, liters: 0, amount: 95000 }],
})

test('mostrar «carga incompleta» cuando las cargas completas suman cero litros', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [tripWithZeroLiters])
  const storedResponse = await request.get(`/trips/${tripWithZeroLiters.id}`)
  expect(storedResponse.status()).toBe(200)
  const stored = (await storedResponse.json()) as {
    fuelLoads: readonly { id: string; liters: number | null }[]
  }
  expect(stored.fuelLoads).toEqual([
    {
      id: 'carga-cero-litros',
      odometer: 120100,
      liters: 0,
      amount: 95000,
      paymentMethod: 'cash',
      fuelDate: seedFuelDate,
      fuelGuide: 'E2E-1',
      creditPaid: false,
      creditPaidAt: null,
    },
  ])

  await page.goto(`/fletes/${tripWithZeroLiters.id}/editar`)
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await selectTripTab(page, 'Combustible y odómetro')

  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await expect(editor.getByText('carga incompleta', { exact: true })).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
  await expect(
    editor.getByText('Rendimiento: no hay registro de cargas', { exact: true }),
  ).toHaveCount(0)
  await expect(
    fuelLoadGroup(page, 1).getByLabel('Litros', { exact: true }),
  ).toHaveValue('0,00')
})

/** Dos viajes con una carga completa cada uno: uno con distancia cero y otro negativa. */
const tripsWithNonPositiveDistance = [
  {
    ...tripWithOneCompleteFuel,
    id: 'flete-distancia-cero',
    date: '2026-05-14',
    startOdometer: 120600,
    endOdometer: 120600,
  },
  {
    ...tripWithOneCompleteFuel,
    id: 'flete-distancia-negativa',
    date: '2026-05-13',
    destination: 'Talca',
    startOdometer: 120600,
    endOdometer: 120000,
  },
]

test('mostrar «carga incompleta» cuando la distancia no es positiva', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, tripsWithNonPositiveDistance)

  // Cada editor de la API se abre por su ruta.
  await page.goto('/fletes/flete-distancia-cero/editar')
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await selectTripTab(page, 'Combustible y odómetro')
  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await expect(editor.getByText('carga incompleta', { exact: true })).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)

  await page.goto('/fletes/flete-distancia-negativa/editar')
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await selectTripTab(page, 'Combustible y odómetro')
  await expect(editor).toBeVisible()
  await expect(editor.getByText('carga incompleta', { exact: true })).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
})
