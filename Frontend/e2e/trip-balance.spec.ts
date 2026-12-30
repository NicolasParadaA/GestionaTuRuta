import { expect, test, type APIRequestContext, type Page } from './fixtures'
import { seedExpensesViaApi } from './apiExpenses'
import { seedTripsViaApi } from './apiTrips'
import { openTripCard, seedExpense, selectTripTab } from './support'

/**
 * Historia 4 — Saldo del flete (`plan.md`, «Historia 4»).
 *
 * El saldo de un flete es lo que le abonaron menos lo que costó: se calcula al leer, no se guarda.
 * Vive en «Mis fletes», dentro de la fila de cada flete, para que el chofer lo vea sin entrar.
 *
 * Historia 4: «Mis fletes» lee el flete con sus abonos y sus gastos de la API (Historias 6 y 7).
 * El saldo que muestra la lista es entonces los abonos del flete menos sus gastos. Estas pruebas
 * siembran el flete y sus gastos por la API; las afirmaciones se hacen siempre sobre lo que
 * muestra la pantalla.
 */

/** Un flete guardado con un abono de $300.000: lo que el chofer tiene anotado de ese viaje. */
const trip = {
  id: 'flete-1',
  finished: false,
  updatedAt: '',
  guide: 'F-100',
  date: '2026-06-14',
  deliveryDate: '2026-06-15',
  origin: 'Maipú',
  destination: 'Rancagua',
  product: 'Asfalto',
  weight: 28000,
  startOdometer: null,
  endOdometer: null,
  fuelLoads: [],
  departure: '08:00',
  arrival: '12:30',
  notes: '',
  advances: [
    {
      id: 'abono-1',
      date: '2026-06-14',
      concept: 'Abono del jefe',
      amount: 300000,
      category: 'toll',
    },
  ],
} as const

/** Dos gastos del mismo flete que suman $98.000, para que el saldo sea una resta de verdaderas. */
const expenses = [
  seedExpense({
    id: 'gasto-1',
    date: '2026-06-14',
    concept: 'Peaje',
    amount: 4000,
    tripId: 'flete-1',
    category: 'toll',
  }),
  seedExpense({
    id: 'gasto-2',
    date: '2026-06-14',
    concept: 'Almuerzo',
    amount: 94000,
    tripId: 'flete-1',
    category: 'food',
  }),
]

/**
 * Deja el flete y sus gastos en la API, sin pasar por los formularios.
 */
async function seed(
  request: APIRequestContext,
  seeded: {
    trips: readonly Record<string, unknown>[]
    expenses: readonly Record<string, unknown>[]
  },
): Promise<void> {
  await seedTripsViaApi(request, seeded.trips)
  await seedExpensesViaApi(request, seeded.expenses)
}

/** La fila del único flete de la lista. */
const onlyRow = (page: Page) => page.getByRole('main').getByRole('listitem')

test('el saldo de un flete es sus abonos menos sus gastos', async ({ page, request }) => {
  await seed(request, { trips: [trip], expenses })

  await page.goto('/fletes')

  const row = onlyRow(page)
  await expect(row).toHaveCount(1)
  await openTripCard(row)
  await expect(row.getByText('Saldo')).toBeVisible()
  await expect(
    row,
    'los $300.000 abonados menos los $98.000 gastados dejan $202.000',
  ).toContainText('$202.000')
  await expect(row.getByText('Abonos', { exact: true }).locator('..')).toContainText('$300.000')
})

/** Un flete en el que los gastos superan al abono: el saldo tiene que salir en negativo. */
const shortTrip = {
  id: 'flete-2',
  finished: false,
  updatedAt: '',
  guide: 'F-200',
  date: '2026-06-15',
  deliveryDate: '2026-06-16',
  origin: 'Rancagua',
  destination: 'Santiago',
  product: 'Áridos',
  weight: 30000,
  startOdometer: null,
  endOdometer: null,
  fuelLoads: [],
  departure: '07:00',
  arrival: '11:00',
  notes: '',
  advances: [
    {
      id: 'abono-2',
      date: '2026-06-15',
      concept: 'Abono del jefe',
      amount: 100000,
      category: 'toll',
    },
  ],
}

const shortExpenses = [
  seedExpense({
    id: 'gasto-3',
    date: '2026-06-15',
    concept: 'Lavado',
    amount: 160000,
    tripId: 'flete-2',
  }),
]

test('un flete que gastó más de lo abonado muestra el saldo en negativo', async ({ page, request }) => {
  await seed(request, { trips: [shortTrip], expenses: shortExpenses })

  await page.goto('/fletes')

  const row = onlyRow(page)
  await expect(row).toHaveCount(1)
  await openTripCard(row)
  const negative = row.getByText('-$60.000', { exact: true })
  await expect(
    row,
    'los $100.000 abonados menos los $160.000 gastados dejan -$60.000',
  ).toContainText('-$60.000')
  await expect(negative, 'el saldo negativo se muestra en rojo').toHaveClass(/text-red-600/)
  await expect(row.getByText('$160.000', { exact: true })).toBeVisible()
  await expect(row.getByText('Abonos', { exact: true }).locator('..')).toContainText('$100.000')
})

/** Un flete con un abono y un gasto sin monto, además de montos sí anotados. */
const tripWithEmptyAmounts = {
  ...trip,
  id: 'flete-3',
  guide: 'F-300',
  date: '2026-06-16',
  advances: [
    {
      id: 'abono-3',
      date: '2026-06-16',
      concept: 'Abono del jefe',
      amount: 300000,
      category: 'toll',
    },
    {
      id: 'abono-4',
      date: '2026-06-16',
      concept: 'Abono por completar',
      amount: null,
      category: 'toll',
    },
  ],
}

const expensesWithEmptyAmount = [
  seedExpense({
    id: 'gasto-4',
    date: '2026-06-16',
    concept: 'Peaje',
    amount: 98000,
    tripId: 'flete-3',
  }),
  seedExpense({
    id: 'gasto-5',
    date: '2026-06-16',
    concept: 'Almuerzo por completar',
    amount: null,
    tripId: 'flete-3',
  }),
]

test('un gasto sin monto cuenta como cero en el saldo', async ({ page, request }) => {
  await seed(request, { trips: [tripWithEmptyAmounts], expenses: expensesWithEmptyAmount })

  await page.goto('/fletes')

  const row = onlyRow(page)
  await expect(row).toHaveCount(1)
  await openTripCard(row)
  await expect(
    row,
    'el abono y el gasto sin monto cuentan como cero: $300.000 menos $98.000 dejan $202.000',
  ).toContainText('$202.000')
  await expect(row.getByText('Abonos', { exact: true }).locator('..')).toContainText('$300.000')
})

test('corregir un monto en el editor cambia el saldo al volver a la lista', async ({ page, request }) => {
  await seed(request, { trips: [trip], expenses })

  await page.goto('/fletes')
  const initialRow = onlyRow(page)
  await expect(initialRow).toHaveCount(1)
  await openTripCard(initialRow)
  await expect(initialRow, 'saldo antes de corregir el gasto: $300.000 menos $98.000').toContainText(
    '$202.000',
  )

  // El editor del flete lee su núcleo, sus abonos y sus gastos de la API; se corrige un gasto, que
  // es lo que la lista resta.
  await page.goto(`/fletes/${trip.id}/editar`)
  await selectTripTab(page, 'Gastos del flete')
  const secondExpense = page.getByRole('group', { name: 'Gasto 2', exact: true })
  await expect(secondExpense.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('food')
  await secondExpense.getByLabel('Monto del gasto', { exact: true }).fill('44000')
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const storedResponse = await request.get(`/trips/${trip.id}`)
  expect(storedResponse.status()).toBe(200)
  const stored = (await storedResponse.json()) as {
    destination: string
    advances: readonly { id: string }[]
  }
  expect(stored.destination).toBe(trip.destination)
  expect(stored.advances.map((advance) => advance.id)).toEqual(['abono-1'])

  const updatedRow = onlyRow(page)
  await expect(updatedRow).toHaveCount(1)
  await openTripCard(updatedRow)
  await expect(
    updatedRow,
    'los $300.000 abonados menos $48.000 gastados dejan $252.000',
  ).toContainText('$252.000')
})
