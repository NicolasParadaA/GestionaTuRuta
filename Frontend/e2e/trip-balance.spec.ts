import { expect, test, type Page } from '@playwright/test'

/**
 * Historia 4 — Saldo del flete (`plan.md`, «Historia 4»).
 *
 * El saldo de un flete es lo que le abonaron menos lo que costó: se calcula al leer, no se guarda.
 * Vive en «Mis fletes», dentro de la fila de cada flete, para que el chofer lo vea sin entrar.
 *
 * Estas pruebas siembran el almacenamiento con un flete ya armado —abonos y gastos, cada uno en su
 * clave— porque llegar a $300.000 de abonos por el formulario sería probar el formulario, no el
 * saldo. Las afirmaciones se hacen siempre sobre lo que muestra la pantalla, nunca sobre
 * `localStorage`.
 */

const tripsKey = 'mi-cuaderno-de-ruta.fletes.v1'
const expensesKey = 'mi-cuaderno-de-ruta.gastos.v1'

/** Un flete guardado con un abono de $300.000: lo que el chofer tiene anotado de ese viaje. */
const trip = {
  id: 'flete-1',
  guide: 'F-100',
  date: '2026-06-14',
  origin: 'Maipú',
  destination: 'Rancagua',
  product: 'Asfalto',
  weight: 28000,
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

/** Deja en el navegador los fletes y los gastos ya guardados, sin pasar por los formularios. */
async function seed(
  page: Page,
  seeded: { trips: readonly unknown[]; expenses: readonly unknown[] },
): Promise<void> {
  await page.goto('/')
  await page.evaluate(
    ({ tripsKey, expensesKey, trips, expenses }) => {
      window.localStorage.setItem(tripsKey, trips)
      window.localStorage.setItem(expensesKey, expenses)
    },
    {
      tripsKey,
      expensesKey,
      trips: JSON.stringify(seeded.trips),
      expenses: JSON.stringify(seeded.expenses),
    },
  )
}

/** La fila del único flete de la lista. */
const onlyRow = (page: Page) => page.getByRole('main').getByRole('listitem')

test('el saldo de un flete es sus abonos menos sus gastos', async ({ page }) => {
  await seed(page, { trips: [trip], expenses })

  await page.goto('/fletes')

  const row = onlyRow(page)
  await expect(row).toHaveCount(1)
  await expect(row.getByText('Saldo')).toBeVisible()
  await expect(row, '$300.000 abonados menos $98.000 gastados').toContainText('$202.000')
})

/** Un flete en el que los gastos superan al abono: el saldo tiene que salir en negativo. */
const shortTrip = {
  id: 'flete-2',
  guide: 'F-200',
  date: '2026-06-15',
  origin: 'Rancagua',
  destination: 'Santiago',
  product: 'Áridos',
  weight: 30000,
  departure: '07:00',
  arrival: '11:00',
  notes: '',
  advances: [{ id: 'abono-2', date: '2026-06-15', concept: 'Abono del jefe', amount: 100000 }],
  expenses: [],
}

const shortExpenses = [
  { id: 'gasto-3', date: '2026-06-15', concept: 'Combustible', amount: 160000, tripId: 'flete-2' },
]

test('un flete que gastó más de lo abonado muestra el saldo en negativo', async ({ page }) => {
  await seed(page, { trips: [shortTrip], expenses: shortExpenses })

  await page.goto('/fletes')

  const row = onlyRow(page)
  await expect(row).toHaveCount(1)
  const negative = row.getByText('-$60.000', { exact: true })
  await expect(row, '$100.000 abonados menos $160.000 gastados').toContainText('-$60.000')
  await expect(negative, 'el saldo negativo se muestra en rojo').toHaveClass(/text-red-600/)
  await expect(row.getByText('$100.000', { exact: true })).toBeVisible()
  await expect(row.getByText('$160.000', { exact: true })).toBeVisible()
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

test('un abono y un gasto sin monto cuentan como cero', async ({ page }) => {
  await seed(page, { trips: [tripWithEmptyAmounts], expenses: expensesWithEmptyAmount })

  await page.goto('/fletes')

  const row = onlyRow(page)
  await expect(row).toHaveCount(1)
  await expect(row, '$300.000 abonados menos $98.000 gastados; los montos por completar no restan ni suman')
    .toContainText('$202.000')
})

test('corregir un monto en el editor cambia el saldo al volver a la lista', async ({ page }) => {
  await seed(page, { trips: [trip], expenses })

  await page.goto('/fletes')
  const initialRow = onlyRow(page)
  await expect(initialRow).toHaveCount(1)
  await expect(initialRow, 'saldo antes de corregir el abono').toContainText('$202.000')

  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  const advance = page.getByRole('group', { name: 'Abono 1', exact: true })
  await advance.getByLabel('Monto recibido (CLP)', { exact: true }).fill('250000')
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const updatedRow = onlyRow(page)
  await expect(updatedRow).toHaveCount(1)
  await expect(updatedRow, '$250.000 abonados menos $98.000 gastados').toContainText('$152.000')
})
