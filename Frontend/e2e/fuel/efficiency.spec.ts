import { expect, test } from '../fixtures'
import {
  fuelLoadGroup,
  openTripCard,
  seedApiTripsWithExpenses,
  seedTrip,
  selectTripTab,
} from '../support'

/** Un flete con sus dos odómetros y dos cargas completas: 600 km entre 300 L dan 2,00 km/L. */
const tripWithEfficiency = seedTrip({
  id: 'flete-rendimiento-1',
  date: '2026-05-14',
  destination: 'Rancagua',
  startOdometer: 120000,
  endOdometer: 120600,
  fuelLoads: [
    { id: 'carga-rendimiento-1', odometer: 120100, liters: 200, amount: 190000 },
    { id: 'carga-rendimiento-2', odometer: 120500, liters: 100, amount: 95000 },
  ],
})

test('calcular km/L con la distancia y los litros de las cargas completas', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [tripWithEfficiency])
  const storedResponse = await request.get(`/trips/${tripWithEfficiency.id}`)
  expect(storedResponse.status()).toBe(200)
  const stored = (await storedResponse.json()) as {
    fuelLoads: readonly { id: string; liters: number | null }[]
  }
  expect(stored.fuelLoads.map((load) => load.id)).toEqual([
    'carga-rendimiento-1',
    'carga-rendimiento-2',
  ])

  await page.goto(`/fletes/${tripWithEfficiency.id}/editar`)
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await selectTripTab(page, 'Combustible y odómetro')

  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await expect(editor.getByRole('heading', { name: 'Combustible' })).toBeVisible()
  const efficiency = editor.getByLabel('Rendimiento', { exact: true })
  await expect(efficiency).toBeVisible()
  await expect(efficiency).toHaveText('2,00 km/L')
  await expect(
    editor.getByText('Rendimiento: no hay registro de cargas', { exact: true }),
  ).toHaveCount(0)
  await expect(editor.getByText('carga incompleta', { exact: true })).toHaveCount(0)
})

/** El mismo viaje de 600 km, ahora con una tercera carga incompleta de 100 L sin monto. */
const tripWithIncompleteFuel = {
  ...tripWithEfficiency,
  id: 'flete-rendimiento-2',
  fuelLoads: [
    ...tripWithEfficiency.fuelLoads,
    { id: 'carga-rendimiento-3', odometer: 120400, liters: 100, amount: null },
  ],
}

test('calcular km/L aunque haya una carga incompleta y avisarla', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [tripWithIncompleteFuel])
  const storedResponse = await request.get(`/trips/${tripWithIncompleteFuel.id}`)
  expect(storedResponse.status()).toBe(200)
  const stored = (await storedResponse.json()) as {
    fuelLoads: readonly { id: string; amount: number | null }[]
  }
  expect(stored.fuelLoads).toHaveLength(3)
  expect(stored.fuelLoads[2]?.amount).toBeNull()

  await page.goto(`/fletes/${tripWithIncompleteFuel.id}/editar`)
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await selectTripTab(page, 'Combustible y odómetro')

  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await expect(editor.getByRole('group', { name: /^Carga \d+$/ })).toHaveCount(3)
  const incomplete = fuelLoadGroup(page, 3)
  await expect(incomplete.getByLabel('Litros', { exact: true })).toHaveValue('100,00')
  await expect(incomplete.getByLabel('Monto (CLP)', { exact: true })).toHaveValue('')

  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveText('2,00 km/L')
  await expect(editor.getByText('carga incompleta', { exact: true })).toBeVisible()
})

/** Dos viajes con cargas completas a los que les falta un extremo del odómetro. */
const tripsWithoutOdometer = [
  {
    ...tripWithEfficiency,
    id: 'flete-sin-inicial',
    date: '2026-05-14',
    destination: 'Rancagua',
    startOdometer: null,
  },
  {
    ...tripWithEfficiency,
    id: 'flete-sin-final',
    date: '2026-05-13',
    destination: 'Talca',
    endOdometer: null,
  },
]

test('avisar carga incompleta sin km/L cuando falta el odómetro inicial o el final', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, tripsWithoutOdometer)

  // Cada editor de la API se abre por su ruta.
  await page.goto('/fletes/flete-sin-inicial/editar')
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await selectTripTab(page, 'Combustible y odómetro')
  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
  await expect(editor.getByText('carga incompleta', { exact: true })).toBeVisible()

  await page.goto('/fletes/flete-sin-final/editar')
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await selectTripTab(page, 'Combustible y odómetro')
  await expect(editor).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
  await expect(editor.getByText('carga incompleta', { exact: true })).toBeVisible()
})

/** Un viaje sin cargas y otro con una sola carga incompleta: ninguno tiene cargas completas. */
const tripsWithoutCompleteFuel = [
  {
    ...tripWithEfficiency,
    id: 'flete-sin-cargas',
    date: '2026-05-14',
    destination: 'Rancagua',
    fuelLoads: [],
  },
  {
    ...tripWithEfficiency,
    id: 'flete-solo-incompleta',
    date: '2026-05-13',
    destination: 'Talca',
    fuelLoads: [{ id: 'carga-sin-monto', odometer: 120400, liters: 100, amount: null }],
  },
]

test('avisar no hay registro de cargas o carga incompleta sin km/L cuando no hay cargas completas', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, tripsWithoutCompleteFuel)

  // La tarjeta de «Mis fletes» usa el mismo resumen que el editor, con el rótulo una sola vez.
  await page.goto('/fletes')
  const cards = page.getByRole('main').getByRole('listitem')
  const cardWithoutLoads = cards.filter({ hasText: 'Rancagua' })
  await openTripCard(cardWithoutLoads)
  await expect(
    cardWithoutLoads.getByText('Rendimiento: no hay registro de cargas', { exact: true }),
  ).toBeVisible()
  await expect(cardWithoutLoads.getByText('Rendimiento', { exact: true })).toHaveCount(0)
  await expect(cardWithoutLoads.getByText('carga incompleta', { exact: true })).toHaveCount(0)

  const cardIncomplete = cards.filter({ hasText: 'Talca' })
  await openTripCard(cardIncomplete)
  await expect(cardIncomplete.getByText('carga incompleta', { exact: true })).toBeVisible()
  await expect(
    cardIncomplete.getByText('Rendimiento: no hay registro de cargas', { exact: true }),
  ).toHaveCount(0)
  await expect(cardIncomplete.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)

  // Cada editor de la API se abre por su ruta.
  await page.goto('/fletes/flete-sin-cargas/editar')
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await selectTripTab(page, 'Combustible y odómetro')
  await expect(editor.getByRole('group', { name: 'Carga 1', exact: true })).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
  await expect(
    editor.getByText('Rendimiento: no hay registro de cargas', { exact: true }),
  ).toBeVisible()
  await expect(editor.getByText('Rendimiento', { exact: true })).toHaveCount(0)
  await expect(editor.getByText('carga incompleta', { exact: true })).toHaveCount(0)

  await page.goto('/fletes/flete-solo-incompleta/editar')
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await selectTripTab(page, 'Combustible y odómetro')
  await expect(editor).toBeVisible()
  await expect(editor.getByRole('group', { name: 'Carga 1', exact: true })).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
  await expect(editor.getByText('carga incompleta', { exact: true })).toBeVisible()
  await expect(
    editor.getByText('Rendimiento: no hay registro de cargas', { exact: true }),
  ).toHaveCount(0)
})
