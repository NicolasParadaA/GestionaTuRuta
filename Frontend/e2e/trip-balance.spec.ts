import { expect, test, type APIRequestContext, type Page } from './fixtures'
import { seedTripsViaApi } from './apiTrips'
import { seedStorage } from './support'

/**
 * Historia 4 — Saldo del flete (`plan.md`, «Historia 4»).
 *
 * El saldo de un flete es lo que le abonaron menos lo que costó: se calcula al leer, no se guarda.
 * Vive en «Mis fletes», dentro de la fila de cada flete, para que el chofer lo vea sin entrar.
 *
 * Historia 1: «Mis fletes» ya lee los fletes de la API (solo el núcleo), mientras que los gastos
 * siguen en `localStorage` hasta las Historias 5–6. Los abonos anidados de un flete de la API
 * todavía llegan vacíos, así que el saldo que muestra hoy la lista es `$0` de abonos menos los
 * gastos locales del flete. Estas pruebas siembran el flete por la API y sus gastos en el almacén
 * local para reflejar ese reparto temporal; las afirmaciones se hacen siempre sobre lo que muestra
 * la pantalla, nunca sobre `localStorage`.
 */

/** Un flete guardado con un abono de $300.000: lo que el chofer tiene anotado de ese viaje. */
const trip = {
  id: 'flete-1',
  updatedAt: '',
  guide: 'F-100',
  date: '2026-06-14',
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
    { id: 'abono-1', date: '2026-06-14', concept: 'Abono del jefe', amount: 300000 },
  ],
  expenses: [],
} as const

/** Dos gastos del mismo flete que suman $98.000, para que el saldo sea una resta de verdaderas. */
const expenses = [
  { id: 'gasto-1', date: '2026-06-14', concept: 'Peaje', amount: 4000, tripId: 'flete-1' },
  { id: 'gasto-2', date: '2026-06-14', concept: 'Almuerzo', amount: 94000, tripId: 'flete-1' },
] as const

/**
 * Deja el flete en la API y sus gastos en el almacén local que «Mis fletes» todavía lee, sin pasar
 * por los formularios. `legacyTrips` precarga además un flete heredado para abrir el editor por su
 * ruta directa, que sigue viviendo en `localStorage` hasta las Historias 3 y 5–6.
 */
async function seed(
  page: Page,
  request: APIRequestContext,
  seeded: {
    trips: readonly Record<string, unknown>[]
    expenses: readonly unknown[]
    legacyTrips?: readonly unknown[]
  },
): Promise<void> {
  await seedTripsViaApi(request, seeded.trips)
  await seedStorage(page, {
    ...(seeded.legacyTrips === undefined ? {} : { trips: seeded.legacyTrips }),
    expenses: seeded.expenses,
    clock: false,
    mode: 'per-key',
    onlyProvidedKeys: true,
  })
}

/** La fila del único flete de la lista. */
const onlyRow = (page: Page) => page.getByRole('main').getByRole('listitem')

test('el saldo de un flete es sus abonos menos sus gastos', async ({ page, request }) => {
  await seed(page, request, { trips: [trip], expenses })

  await page.goto('/fletes')

  const row = onlyRow(page)
  await expect(row).toHaveCount(1)
  await expect(row.getByText('Saldo')).toBeVisible()
  await expect(
    row,
    'Historia 1: los abonos de la API todavía llegan vacíos; el saldo es $0 menos $98.000 gastados',
  ).toContainText('-$98.000')
  await expect(row.getByText('Abonos', { exact: true }).locator('..')).toContainText('$0')
})

/** Un flete en el que los gastos superan al abono: el saldo tiene que salir en negativo. */
const shortTrip = {
  id: 'flete-2',
  updatedAt: '',
  guide: 'F-200',
  date: '2026-06-15',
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
  advances: [{ id: 'abono-2', date: '2026-06-15', concept: 'Abono del jefe', amount: 100000 }],
  expenses: [],
}

const shortExpenses = [
  { id: 'gasto-3', date: '2026-06-15', concept: 'Combustible', amount: 160000, tripId: 'flete-2' },
]

test('un flete que gastó más de lo abonado muestra el saldo en negativo', async ({ page, request }) => {
  await seed(page, request, { trips: [shortTrip], expenses: shortExpenses })

  await page.goto('/fletes')

  const row = onlyRow(page)
  await expect(row).toHaveCount(1)
  const negative = row.getByText('-$160.000', { exact: true })
  await expect(
    row,
    'Historia 1: sin abonos en la API, los $160.000 gastados dejan el saldo negativo',
  ).toContainText('-$160.000')
  await expect(negative, 'el saldo negativo se muestra en rojo').toHaveClass(/text-red-600/)
  await expect(row.getByText('$160.000', { exact: true })).toBeVisible()
  await expect(row.getByText('Abonos', { exact: true }).locator('..')).toContainText('$0')
})

/** Un flete con un abono y un gasto sin monto, además de montos sí anotados. */
const tripWithEmptyAmounts = {
  ...trip,
  id: 'flete-3',
  guide: 'F-300',
  date: '2026-06-16',
  advances: [
    { id: 'abono-3', date: '2026-06-16', concept: 'Abono del jefe', amount: 300000 },
    { id: 'abono-4', date: '2026-06-16', concept: 'Abono por completar', amount: null },
  ],
}

const expensesWithEmptyAmount = [
  { id: 'gasto-4', date: '2026-06-16', concept: 'Peaje', amount: 98000, tripId: 'flete-3' },
  { id: 'gasto-5', date: '2026-06-16', concept: 'Almuerzo por completar', amount: null, tripId: 'flete-3' },
]

test('un gasto sin monto cuenta como cero en el saldo', async ({ page, request }) => {
  await seed(page, request, { trips: [tripWithEmptyAmounts], expenses: expensesWithEmptyAmount })

  await page.goto('/fletes')

  const row = onlyRow(page)
  await expect(row).toHaveCount(1)
  await expect(
    row,
    'el gasto sin monto cuenta como cero; los abonos de la API siguen vacíos en la Historia 1',
  ).toContainText('-$98.000')
})

test('corregir un monto en el editor cambia el saldo al volver a la lista', async ({ page, request }) => {
  await seed(page, request, { trips: [trip], expenses, legacyTrips: [trip] })

  await page.goto('/fletes')
  const initialRow = onlyRow(page)
  await expect(initialRow).toHaveCount(1)
  await expect(initialRow, 'saldo antes de corregir el gasto local').toContainText('-$98.000')

  // Historia 1: el editor del flete sigue en `localStorage` hasta las Historias 3 y 5–6; se entra
  // por la ruta directa del flete sembrado y se corrige un gasto, que es lo que la lista resta hoy.
  await page.goto(`/fletes/${trip.id}/editar`)
  const secondExpense = page.getByRole('group', { name: 'Gasto 2', exact: true })
  await expect(secondExpense.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Almuerzo')
  await secondExpense.getByLabel('Monto del gasto', { exact: true }).fill('44000')
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const updatedRow = onlyRow(page)
  await expect(updatedRow).toHaveCount(1)
  await expect(updatedRow, '$0 abonados menos $48.000 gastados').toContainText('-$48.000')
})
