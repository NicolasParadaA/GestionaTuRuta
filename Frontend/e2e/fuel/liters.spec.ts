import { expect, test, type APIRequestContext } from '../fixtures'
import {
  expandFuel,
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
  fuelLoads: StoredFuelLoad[]
}

/** Lee el flete guardado en la API para comprobar que los litros crudos persisten allí. */
async function storedTrip(
  request: APIRequestContext,
  tripId: string,
): Promise<StoredTrip> {
  const response = await request.get(`/trips/${tripId}`)
  expect(response.status()).toBe(200)
  return (await response.json()) as StoredTrip
}

test('mostrar los litros de cada carga y el total del flete con dos decimales es-CL en el editor', async ({
  page,
  request,
}) => {
  const trip = seedTrip({
    id: 'flete-litros-editor',
    date: '2026-05-14',
    destination: 'Rancagua',
    fuelLoads: [
      { id: 'carga-1', odometer: 120100, liters: 200.5, amount: 190000 },
      { id: 'carga-2', odometer: 120500, liters: 124.75, amount: 95000 },
    ],
  })
  await seedApiTripsWithExpenses(page, request, [trip])

  await page.goto(`/fletes/${trip.id}/editar`)
  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await selectTripTab(page, 'Combustible y odómetro')

  await expect(
    fuelLoadGroup(page, 1).getByLabel('Litros', { exact: true }),
  ).toHaveValue('200,50')
  await expect(
    fuelLoadGroup(page, 2).getByLabel('Litros', { exact: true }),
  ).toHaveValue('124,75')

  const total = editor.getByLabel('Total de litros', { exact: true })
  await expect(total).toHaveText('325,25 L')
})

test('crear un flete con litros con coma, guardar el valor crudo y conservarlo al reabrir', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [])

  await page.goto('/fletes/nuevo')
  await page.getByLabel('Fecha', { exact: true }).fill('2026-05-14')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await expandFuel(page)

  const load = fuelLoadGroup(page, 1)
  await load.getByLabel('Litros', { exact: true }).fill('325,25')
  await load.getByLabel('Fecha de carga', { exact: true }).fill('2026-05-14')
  await load.getByLabel('Número de guía', { exact: true }).fill('E2E-1')
  await load.getByLabel('Método de pago', { exact: true }).selectOption({ label: 'Efectivo' })
  const editor = page.getByRole('region', { name: 'Nuevo flete' })
  await expect(editor.getByLabel('Total de litros', { exact: true })).toHaveText('325,25 L')

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const listed = await request.get('/trips')
  expect(listed.status()).toBe(200)
  const trips = (await listed.json()) as { id: string }[]
  expect(trips).toHaveLength(1)
  const tripId = trips[0]?.id ?? ''
  const stored = await storedTrip(request, tripId)
  expect(stored.fuelLoads).toEqual([
    {
      id: expect.any(String),
      odometer: null,
      liters: 325.25,
      amount: null,
      paymentMethod: 'cash',
      fuelDate: '2026-05-14',
      fuelGuide: 'E2E-1',
      creditPaid: false,
      creditPaidAt: null,
    },
  ])

  await page.goto(`/fletes/${tripId}/editar`)
  await selectTripTab(page, 'Combustible y odómetro')
  await expect(
    fuelLoadGroup(page, 1).getByLabel('Litros', { exact: true }),
  ).toHaveValue('325,25')
  await expect(
    page.getByRole('region', { name: 'Editar flete' }).getByLabel('Total de litros', { exact: true }),
  ).toHaveText('325,25 L')
})

test('preservar el valor crudo guardado aunque la pantalla muestre dos decimales', async ({
  page,
  request,
}) => {
  const trip = seedTrip({
    id: 'flete-litros-crudo',
    date: '2026-05-14',
    destination: 'Rancagua',
    fuelLoads: [
      { id: 'carga-cruda', odometer: 120100, liters: 325.125, amount: 280000 },
    ],
  })
  await seedApiTripsWithExpenses(page, request, [trip])

  await page.goto(`/fletes/${trip.id}/editar`)
  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await selectTripTab(page, 'Combustible y odómetro')
  await expect(
    fuelLoadGroup(page, 1).getByLabel('Litros', { exact: true }),
  ).toHaveValue('325,13')
  await expect(editor.getByLabel('Total de litros', { exact: true })).toHaveText('325,13 L')

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const stored = await storedTrip(request, trip.id)
  expect(stored.fuelLoads).toEqual([
    {
      id: 'carga-cruda',
      odometer: 120100,
      liters: 325.125,
      amount: 280000,
      paymentMethod: 'cash',
      fuelDate: seedFuelDate,
      fuelGuide: 'E2E-1',
      creditPaid: false,
      creditPaidAt: null,
    },
  ])
})

test('rechazar litros inválidos o negativos sin convertirlos en vacío ni guardar el flete', async ({
  page,
  request,
}) => {
  const trip = seedTrip({
    id: 'flete-litros-invalidos',
    date: '2026-05-14',
    destination: 'Rancagua',
    fuelLoads: [
      { id: 'carga-valida', odometer: 120100, liters: 80, amount: 95000 },
    ],
  })
  await seedApiTripsWithExpenses(page, request, [trip])

  await page.goto(`/fletes/${trip.id}/editar`)
  const editor = page.getByRole('region', { name: 'Editar flete' })
  await selectTripTab(page, 'Combustible y odómetro')
  const input = fuelLoadGroup(page, 1).getByLabel('Litros', { exact: true })
  await expect(input).toHaveValue('80,00')

  await input.fill('abc')
  await expect(
    page.getByText('Escribe los litros como un número, por ejemplo 325,25.', { exact: true }),
  ).toBeVisible()
  await expect(editor.getByLabel('Total de litros', { exact: true })).toHaveText('80,00 L')

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL(`/fletes/${trip.id}/editar`)
  await expect(
    page.getByText('Revisa los litros de las cargas: deben ser números no negativos.', {
      exact: true,
    }),
  ).toBeVisible()
  expect((await storedTrip(request, trip.id)).fuelLoads[0]?.liters).toBe(80)

  await input.fill('-5')
  await expect(
    page.getByText('Los litros no pueden ser negativos.', { exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL(`/fletes/${trip.id}/editar`)
  expect((await storedTrip(request, trip.id)).fuelLoads[0]?.liters).toBe(80)

  await input.fill('80,75')
  await expect(
    page.getByText('Los litros no pueden ser negativos.', { exact: true }),
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const stored = await storedTrip(request, trip.id)
  expect(stored.fuelLoads[0]?.liters).toBe(80.75)
})
