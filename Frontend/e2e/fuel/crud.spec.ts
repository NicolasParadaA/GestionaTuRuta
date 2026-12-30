import { expect, test, type APIRequestContext } from '../fixtures'
import {
  expandFuel,
  fillFuelLoad,
  fuelLoadGroup,
  seedApiTripsWithExpenses,
  seedFuelDate,
  seedTrip,
  selectTripTab,
} from '../support'

type StoredFuelLoad = {
  id: string
  odometer: number | null
  liters: number | null
  amount: number | null
  paymentMethod: 'cash' | 'shell' | 'copec' | null
  fuelDate: string | null
  fuelGuide: string | null
  creditPaid: boolean
  creditPaidAt: string | null
}

type StoredTrip = {
  date: string
  destination: string
  startOdometer: number | null
  endOdometer: number | null
  fuelLoads: StoredFuelLoad[]
}

/** Lee el flete guardado en la API para comprobar que las cargas persisten allí. */
async function storedTrip(
  request: APIRequestContext,
  tripId: string,
): Promise<StoredTrip> {
  const response = await request.get(`/trips/${tripId}`)
  expect(response.status()).toBe(200)
  return (await response.json()) as StoredTrip
}

test('guardar el odómetro inicial y final y verlos al reabrir el flete', async ({ page, request }) => {
  const trip = seedTrip({ id: 'flete-odometro-1' })
  await seedApiTripsWithExpenses(page, request, [trip])

  await page.goto(`/fletes/${trip.id}/editar`)
  await expect(page).toHaveURL(`/fletes/${trip.id}/editar`)

  await page.getByLabel('Fecha', { exact: true }).fill('2026-05-14')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await expandFuel(page)
  await page.getByLabel('Odómetro inicial (km)', { exact: true }).fill('120000')
  await page.getByLabel('Odómetro final (km)', { exact: true }).fill('120450')

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const stored = await storedTrip(request, trip.id)
  expect(stored.date).toBe('2026-05-14')
  expect(stored.destination).toBe('Rancagua')
  expect(stored.startOdometer).toBe(120000)
  expect(stored.endOdometer).toBe(120450)

  await page.goto(`/fletes/${trip.id}/editar`)
  await expandFuel(page)
  await expect(page.getByLabel('Odómetro inicial (km)', { exact: true })).toHaveValue('120.000')
  await expect(page.getByLabel('Odómetro final (km)', { exact: true })).toHaveValue('120.450')
})

test('agregar dos cargas de combustible y conservar ambas al reabrir el flete', async ({ page, request }) => {
  const trip = seedTrip({ id: 'flete-cargas-1' })
  await seedApiTripsWithExpenses(page, request, [trip])

  await page.goto(`/fletes/${trip.id}/editar`)
  await expect(page).toHaveURL(`/fletes/${trip.id}/editar`)

  await page.getByLabel('Fecha', { exact: true }).fill('2026-05-14')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')

  await fillFuelLoad(page, 1, { odometer: '120100', liters: '80', amount: '95000' })
  await page.getByRole('button', { name: 'Agregar otra carga' }).click()
  await fillFuelLoad(page, 2, { odometer: '120500', liters: '120', amount: '140000' })

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const stored = await storedTrip(request, trip.id)
  expect(stored.date).toBe('2026-05-14')
  expect(stored.destination).toBe('Rancagua')
  expect(stored.fuelLoads).toEqual([
    {
      id: expect.any(String),
      odometer: 120100,
      liters: 80,
      amount: 95000,
      paymentMethod: 'cash',
      fuelDate: '2026-05-14',
      fuelGuide: 'E2E-1',
      creditPaid: false,
      creditPaidAt: null,
    },
    {
      id: expect.any(String),
      odometer: 120500,
      liters: 120,
      amount: 140000,
      paymentMethod: 'cash',
      fuelDate: '2026-05-14',
      fuelGuide: 'E2E-2',
      creditPaid: false,
      creditPaidAt: null,
    },
  ])

  await page.goto(`/fletes/${trip.id}/editar`)
  await expect(page).toHaveURL(`/fletes/${trip.id}/editar`)
  await selectTripTab(page, 'Combustible y odómetro')

  await expect(page.getByRole('group', { name: /^Carga \d+$/ })).toHaveCount(2)

  const first = fuelLoadGroup(page, 1)
  await expect(first).toBeVisible()
  await expect(first.getByLabel('Odómetro carga', { exact: true })).toHaveValue('120.100')
  await expect(first.getByLabel('Litros', { exact: true })).toHaveValue('80,00')
  await expect(first.getByLabel('Monto (CLP)', { exact: true })).toHaveValue('95.000')

  const second = fuelLoadGroup(page, 2)
  await expect(second).toBeVisible()
  await expect(second.getByLabel('Odómetro carga', { exact: true })).toHaveValue('120.500')
  await expect(second.getByLabel('Litros', { exact: true })).toHaveValue('120,00')
  await expect(second.getByLabel('Monto (CLP)', { exact: true })).toHaveValue('140.000')
})

test('guardar una carga incompleta y verla al reabrir el flete', async ({ page, request }) => {
  const trip = seedTrip({ id: 'flete-carga-incompleta-1' })
  await seedApiTripsWithExpenses(page, request, [trip])

  await page.goto(`/fletes/${trip.id}/editar`)
  await expect(page).toHaveURL(`/fletes/${trip.id}/editar`)

  await page.getByLabel('Fecha', { exact: true }).fill('2026-05-14')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')

  await expandFuel(page)
  const completed = fuelLoadGroup(page, 1)
  await completed.getByLabel('Odómetro carga', { exact: true }).fill('120100')
  await completed.getByLabel('Litros', { exact: true }).fill('80')
  await completed.getByLabel('Fecha de carga', { exact: true }).fill('2026-05-14')
  await completed.getByLabel('Número de guía', { exact: true }).fill('E2E-1')
  await completed.getByLabel('Método de pago', { exact: true }).selectOption({ label: 'Efectivo' })

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const stored = await storedTrip(request, trip.id)
  expect(stored.date).toBe('2026-05-14')
  expect(stored.destination).toBe('Rancagua')
  expect(stored.fuelLoads).toEqual([
    {
      id: expect.any(String),
      odometer: 120100,
      liters: 80,
      amount: null,
      paymentMethod: 'cash',
      fuelDate: '2026-05-14',
      fuelGuide: 'E2E-1',
      creditPaid: false,
      creditPaidAt: null,
    },
  ])

  await page.goto(`/fletes/${trip.id}/editar`)
  await expect(page).toHaveURL(`/fletes/${trip.id}/editar`)
  await selectTripTab(page, 'Combustible y odómetro')

  await expect(page.getByRole('group', { name: /^Carga \d+$/ })).toHaveCount(1)

  const reopened = fuelLoadGroup(page, 1)
  await expect(reopened).toBeVisible()
  await expect(reopened.getByLabel('Odómetro carga', { exact: true })).toHaveValue('120.100')
  await expect(reopened.getByLabel('Litros', { exact: true })).toHaveValue('80,00')
  await expect(reopened.getByLabel('Monto (CLP)', { exact: true })).toHaveValue('')
})

/** Un flete de la API con dos cargas de combustible, para mirar su editor. */
const tripWithFuel = seedTrip({
  id: 'flete-fuel-1',
  date: '2026-05-14',
  destination: 'Rancagua',
  advances: [
    {
      id: 'abono-1',
      date: '2026-05-14',
      concept: 'Abono',
      amount: 300000,
      category: 'toll',
    },
  ],
  fuelLoads: [
    { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000 },
    { id: 'carga-2', odometer: 120500, liters: 120, amount: 140000 },
  ],
})

test('mostrar en el editor las cargas persistidas en la API y en su orden', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [tripWithFuel])
  const stored = await storedTrip(request, tripWithFuel.id)
  expect(stored.fuelLoads.map((load) => load.id)).toEqual(['carga-1', 'carga-2'])

  await page.goto(`/fletes/${tripWithFuel.id}/editar`)
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await selectTripTab(page, 'Combustible y odómetro')
  await expect(page.getByRole('heading', { name: 'Combustible' })).toBeVisible()

  const first = fuelLoadGroup(page, 1)
  await expect(first.getByLabel('Monto (CLP)', { exact: true })).toHaveValue('95.000')

  const second = fuelLoadGroup(page, 2)
  await expect(second.getByLabel('Monto (CLP)', { exact: true })).toHaveValue('140.000')
})

test('mostrar en el editor las cargas de combustible de la API y su rendimiento', async ({
  page,
  request,
}) => {
  const trip = seedTrip({
    id: 'flete-fuel-api',
    date: '2026-05-14',
    destination: 'Rancagua',
    startOdometer: 120000,
    endOdometer: 120600,
    fuelLoads: [{ id: 'carga-api', odometer: 120100, liters: 300, amount: 280000 }],
  })
  await seedApiTripsWithExpenses(page, request, [trip])

  await page.goto(`/fletes/${trip.id}/editar`)
  await expect(page).toHaveURL(`/fletes/${trip.id}/editar`)
  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await selectTripTab(page, 'Combustible y odómetro')
  await expect(page.getByRole('group', { name: /^Carga \d+$/ })).toHaveCount(1)

  const only = fuelLoadGroup(page, 1)
  await expect(only.getByLabel('Odómetro carga', { exact: true })).toHaveValue('120.100')
  await expect(only.getByLabel('Litros', { exact: true })).toHaveValue('300,00')
  await expect(only.getByLabel('Monto (CLP)', { exact: true })).toHaveValue('280.000')
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveText('2,00 km/L')

  const stored = await storedTrip(request, trip.id)
  expect(stored.fuelLoads).toEqual([
    {
      id: 'carga-api',
      odometer: 120100,
      liters: 300,
      amount: 280000,
      paymentMethod: 'cash',
      fuelDate: seedFuelDate,
      fuelGuide: 'E2E-1',
      creditPaid: false,
      creditPaidAt: null,
    },
  ])
})

/** Un viaje de 600 km con dos cargas completas: 100 L + 200 L = 300 L dan 2,00 km/L. */
const tripToDeleteFuel = seedTrip({
  id: 'flete-eliminar-carga',
  date: '2026-05-14',
  destination: 'Rancagua',
  startOdometer: 120000,
  endOdometer: 120600,
  fuelLoads: [
    { id: 'carga-eliminar-1', odometer: 120100, liters: 100, amount: 95000 },
    { id: 'carga-eliminar-2', odometer: 120400, liters: 200, amount: 190000 },
  ],
})

test('eliminar una carga de combustible con confirmación', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [tripToDeleteFuel])

  await page.goto(`/fletes/${tripToDeleteFuel.id}/editar`)
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await selectTripTab(page, 'Combustible y odómetro')
  const loads = page.getByRole('group', { name: /^Carga \d+$/ })
  await expect(loads).toHaveCount(2)
  const confirmation = page.getByRole('dialog')

  await fuelLoadGroup(page, 1).getByRole('button', { name: 'Eliminar carga 1' }).click()
  await expect(confirmation).toBeVisible()
  await expect(confirmation).toHaveAccessibleName('¿Eliminar Carga 1?')
  await expect(confirmation).toHaveAccessibleDescription(
    'Se quita solo de este flete. Las demás cargas y los datos del viaje quedan como están.',
  )
  await confirmation.getByRole('button', { name: 'Cancelar' }).click()
  await expect(confirmation).toBeHidden()
  await expect(loads).toHaveCount(2)

  const first = fuelLoadGroup(page, 1)
  await expect(first.getByLabel('Odómetro carga', { exact: true })).toHaveValue('120.100')
  await expect(first.getByLabel('Litros', { exact: true })).toHaveValue('100,00')
  await expect(first.getByLabel('Monto (CLP)', { exact: true })).toHaveValue(
    '95.000',
  )
  const second = fuelLoadGroup(page, 2)
  await expect(second.getByLabel('Odómetro carga', { exact: true })).toHaveValue('120.400')
  await expect(second.getByLabel('Litros', { exact: true })).toHaveValue('200,00')
  await expect(second.getByLabel('Monto (CLP)', { exact: true })).toHaveValue(
    '190.000',
  )

  await fuelLoadGroup(page, 1).getByRole('button', { name: 'Eliminar carga 1' }).click()
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Sí, eliminar carga' }).click()
  await expect(confirmation).toBeHidden()

  await expect(loads).toHaveCount(1)
  const remaining = fuelLoadGroup(page, 1)
  await expect(remaining.getByLabel('Odómetro carga', { exact: true })).toHaveValue(
    '120.400',
  )
  await expect(remaining.getByLabel('Litros', { exact: true })).toHaveValue('200,00')
  await expect(remaining.getByLabel('Monto (CLP)', { exact: true })).toHaveValue(
    '190.000',
  )
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveText('3,00 km/L')
  await expect(editor.getByText('carga incompleta', { exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const stored = await storedTrip(request, tripToDeleteFuel.id)
  expect(stored.startOdometer).toBe(120000)
  expect(stored.endOdometer).toBe(120600)
  expect(stored.fuelLoads).toEqual([
    {
      id: 'carga-eliminar-2',
      odometer: 120400,
      liters: 200,
      amount: 190000,
      paymentMethod: 'cash',
      fuelDate: seedFuelDate,
      fuelGuide: 'E2E-2',
      creditPaid: false,
      creditPaidAt: null,
    },
  ])

  // La carga eliminada dejó de persistirse en la API y no vuelve al reabrir el editor.
  await page.goto(`/fletes/${tripToDeleteFuel.id}/editar`)
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await expect(editor).toBeVisible()
  await selectTripTab(page, 'Combustible y odómetro')
  await expect(loads).toHaveCount(1)
  const reopened = fuelLoadGroup(page, 1)
  await expect(reopened.getByLabel('Odómetro carga', { exact: true })).toHaveValue(
    '120.400',
  )
  await expect(reopened.getByLabel('Litros', { exact: true })).toHaveValue('200,00')
  await expect(reopened.getByLabel('Monto (CLP)', { exact: true })).toHaveValue(
    '190.000',
  )
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveText('3,00 km/L')

  await fuelLoadGroup(page, 1).getByRole('button', { name: 'Eliminar carga 1' }).click()
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Sí, eliminar carga' }).click()
  await expect(confirmation).toBeHidden()
  await expect(loads).toHaveCount(0)
  await expect(
    editor.getByText('Rendimiento: no hay registro de cargas', { exact: true }),
  ).toBeVisible()
  await expect(editor.getByText('Rendimiento', { exact: true })).toHaveCount(0)
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
})
