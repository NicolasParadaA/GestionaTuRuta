import { expect, test } from '../fixtures'
import {
  createExpense,
  currentMonthDate,
  mainRows,
  money,
  seedApiTripsWithExpenses,
  seedTrip,
} from '../support'

/**
 * Historia 8 — S1: gastos generales (`tripId: null`).
 *
 * Un gasto general creado en «Mis gastos» se guarda en la API (`PUT /expenses`), sigue ahí al
 * recargar, participa del total mensual y de los movimientos, y no se adjunta a ningún flete ni
 * cambia su saldo.
 */
test('un gasto general creado en Mis gastos persiste por la API, entra al resumen y no afecta el saldo de ningún flete', async ({
  page,
  request,
}) => {
  const tripId = 'flete-con-abono'
  const trip = seedTrip({
    id: tripId,
    date: currentMonthDate,
    origin: 'Santiago',
    destination: 'Rancagua',
    product: 'Asfalto',
    advances: [
      { id: 'abono-1', date: currentMonthDate, concept: 'Abono del jefe', amount: 100000 },
    ],
  })
  await seedApiTripsWithExpenses(page, request, [trip])

  const generalExpense = { date: currentMonthDate, concept: 'Peaje general', amount: '4000' }
  await page.goto('/gastos')
  await createExpense(page, generalExpense)

  // El gasto quedó en la API como general, sin flete.
  const storedResponse = await request.get('/expenses')
  expect(storedResponse.status()).toBe(200)
  const stored = (await storedResponse.json()) as {
    id: string
    tripId: string | null
    date: string
    concept: string
    amount: number | null
    category: string
    needsReview: boolean
  }[]
  expect(stored).toHaveLength(1)
  expect(stored[0]).toMatchObject({
    tripId: null,
    date: generalExpense.date,
    concept: generalExpense.concept,
    amount: 4000,
    category: 'other',
    needsReview: false,
  })

  // Al recargar sigue en la lista de movimientos, sin ruta de flete.
  await page.reload()
  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  const row = rows.first()
  await expect(row.getByText(generalExpense.concept, { exact: true })).toBeVisible()
  await expect(
    row.getByText(currentMonthDate.split('-').reverse().join('-'), { exact: true }),
  ).toBeVisible()
  await expect(row.getByText(money(4000), { exact: true })).toBeVisible()
  await expect(row.getByText(/Rancagua/)).toHaveCount(0)

  // Participa del total mensual como gasto general (peajes y otros).
  const summary = page.getByRole('complementary', { name: 'Resumen mensual' })
  await expect(
    summary.getByText('Total gastado este mes', { exact: true }).locator('..'),
  ).toContainText(money(4000))
  await expect(
    summary.getByText('Peajes y otros', { exact: true }).locator('..'),
  ).toContainText(money(4000))

  // No se adjunta al único flete: su saldo sigue siendo solo el abono.
  await page.goto('/fletes')
  const tripRow = mainRows(page)
  await expect(tripRow).toHaveCount(1)
  await expect(
    tripRow.first().getByText('Gastos', { exact: true }).locator('..'),
  ).toContainText(money(0))
  await expect(
    tripRow.first().getByText('Saldo', { exact: true }).locator('..'),
  ).toContainText(money(100000))
})
