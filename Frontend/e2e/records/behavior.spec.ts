import { expect, test, type Page } from '../fixtures'
import {
  card,
  group,
  installClock,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
  selectTripTab,
} from '../support'

/**
 * T6 — Editor de flete con registros: comportamiento (S2, S4, S5, S6, S9, S10).
 *
 * Cubre los totales de cada sección al agregar y quitar filas, las fechas de solo lectura que
 * siguen la fecha del flete cuando están vacías sin pisar una fecha guardada, y la edición y el
 * borrado real de un gasto condensado de escritorio. El reloj se fija en diciembre de 2026 para
 * que cualquier fecha visible sea estable.
 *
 * El flete, sus cargas, sus abonos y sus gastos se siembran y persisten por la API. Las pruebas
 * que guardan y reabren parten de ese flete de la API y conservan sus datos entre recargas.
 */

const main = (page: Page) => page.getByRole('main')

/** Valores base del flete que lee el editor en estas pruebas. */
const tripBase = {
  id: 'con-registros',
  date: '2026-12-15',
  deliveryDate: '2026-12-15',
  guide: '4825',
  origin: 'Maipú',
  destination: 'Rancagua',
  product: 'ca-24 Asfalto',
  weight: 18500,
  startOdometer: 148320,
  departure: '07:30',
}

test('el total de cada sección se actualiza al agregar y quitar filas', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  await selectTripTab(page, 'Gastos del flete')
  const expensesCard = card(page, 'Gastos del flete')
  await expect(expensesCard.getByText('$0', { exact: true })).toBeVisible()

  const first = group(page, 'Gasto 1')
  await first.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Peajes' })
  await first.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')
  await expect(expensesCard.getByText('$4.000', { exact: true })).toBeVisible()

  await main(page).getByRole('button', { name: 'Agregar otro gasto', exact: true }).click()
  const second = group(page, 'Gasto 2')
  await second.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Otros' })
  await second
    .getByLabel('Descripción del gasto Otros', { exact: true })
    .fill('Detalle del gasto Otros')
  await second.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('12000')
  await expect(expensesCard.getByText('$16.000', { exact: true })).toBeVisible()

  await second.getByRole('button', { name: 'Eliminar gasto 2', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Sí, eliminar gasto', exact: true })
    .click()
  await expect(expensesCard.getByText('$4.000', { exact: true })).toBeVisible()

  // Combustible y Abonos también muestran y actualizan su total.
  await selectTripTab(page, 'Combustible y odómetro')
  const fuelCard = card(page, 'Combustible y odómetro')
  await expect(fuelCard.getByText('$0', { exact: true })).toBeVisible()
  const load = group(page, 'Carga 1')
  await load.getByLabel('Odómetro carga (km)', { exact: true }).fill('148410')
  await load.getByLabel('Litros', { exact: true }).fill('95')
  await load.getByLabel('Monto de combustible (CLP)', { exact: true }).fill('95000')
  await expect(fuelCard.getByText('$95.000', { exact: true })).toBeVisible()

  await selectTripTab(page, 'Abonos del flete')
  const advancesCard = card(page, 'Abonos')
  await expect(advancesCard.getByText('$0', { exact: true })).toBeVisible()
  const advance = group(page, 'Abono 1')
  await advance
    .getByLabel('Categoría del abono', { exact: true })
    .selectOption({ label: 'Otros' })
  await advance.getByLabel('Descripción del abono Otros', { exact: true }).fill('Abono')
  await advance.getByLabel('Monto recibido (CLP)', { exact: true }).fill('150000')
  await expect(advancesCard.getByText('$150.000', { exact: true })).toBeVisible()
})

test('las fechas readonly siguen la fecha del flete cuando están vacías y conservan la guardada', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        ...tripBase,
        advances: [
          {
            id: 'abono-1',
            date: '',
            concept: 'Abono sin fecha',
            amount: 150000,
            category: 'other',
          },
          {
            id: 'abono-2',
            date: '2026-12-13',
            concept: 'Abono con fecha',
            amount: 40000,
            category: 'other',
          },
        ],
      }),
    ],
    [
      seedExpense({
        id: 'gasto-1',
        tripId: 'con-registros',
        date: '',
        concept: 'Peaje sin fecha',
        amount: 18400,
        category: 'toll',
        needsReview: false,
      }),
      seedExpense({
        id: 'gasto-2',
        tripId: 'con-registros',
        date: '2026-12-10',
        concept: 'Estacionamiento con fecha',
        amount: 12000,
        category: 'toll',
        needsReview: false,
      }),
    ],
  )

  await page.goto('/fletes/con-registros/editar')

  await selectTripTab(page, 'Gastos del flete')
  const firstExpense = group(page, 'Gasto 1')
  const secondExpense = group(page, 'Gasto 2')
  await expect(firstExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('15-12-2026')
  await expect(secondExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('10-12-2026')

  await selectTripTab(page, 'Abonos del flete')
  const firstAdvance = group(page, 'Abono 1')
  const secondAdvance = group(page, 'Abono 2')
  await expect(firstAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveValue('15-12-2026')
  await expect(secondAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveValue('13-12-2026')

  await selectTripTab(page, 'Datos del flete')
  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-20')
  await selectTripTab(page, 'Gastos del flete')
  await expect(firstExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('15-12-2026')
  await selectTripTab(page, 'Abonos del flete')
  await expect(firstAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveValue('20-12-2026')

  await selectTripTab(page, 'Datos del flete')
  await page.getByLabel('Fecha de entrega', { exact: true }).fill('2026-12-20')
  await selectTripTab(page, 'Gastos del flete')
  await expect(firstExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('20-12-2026')
  await expect(secondExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('10-12-2026')
  await selectTripTab(page, 'Abonos del flete')
  await expect(firstAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveValue('20-12-2026')
  await expect(secondAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveValue('13-12-2026')

  // Guardar actualiza el flete y sus gastos en la API; reabrir conserva la fecha efectiva nueva y
  // la fecha propia que ya existía.
  await main(page).getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL('/fletes')

  await page.goto('/fletes/con-registros/editar')
  await expect(page).toHaveURL(/\/fletes\/con-registros\/editar$/)

  await selectTripTab(page, 'Gastos del flete')
  await expect(firstExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('20-12-2026')
  await expect(secondExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('10-12-2026')
  await selectTripTab(page, 'Abonos del flete')
  await expect(firstAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveValue('20-12-2026')
  await expect(secondAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveValue('13-12-2026')
})

test('en escritorio editar y eliminar un gasto condensado guarda y borra de verdad', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        ...tripBase,
        fuelLoads: [
          { id: 'carga-1', odometer: 148410, liters: 95, amount: 102600, paymentMethod: 'cash' },
        ],
      }),
    ],
    [
      seedExpense({
        id: 'gasto-1',
        tripId: 'con-registros',
        date: '',
        concept: 'Peaje Angostura',
        amount: 18400,
        category: 'toll',
        needsReview: false,
      }),
    ],
  )
  await page.goto('/fletes/con-registros/editar')

  await selectTripTab(page, 'Gastos del flete')
  const expensesCard = card(page, 'Gastos del flete')
  const firstExpense = group(page, 'Gasto 1')
  await expect(firstExpense.getByText('Gasto 1 · 15-12-2026', { exact: true })).toBeVisible()

  // Escritura desde la fila condensada de escritorio: categoría y monto.
  await firstExpense.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Repuestos' })
  await firstExpense.getByLabel('Monto del gasto', { exact: true }).fill('20500')
  await expect(expensesCard.getByText('$20.500', { exact: true })).toBeVisible()

  await main(page).getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL('/fletes')
  await page.goto('/fletes/con-registros/editar')
  await expect(page).toHaveURL(/\/fletes\/con-registros\/editar$/)

  await selectTripTab(page, 'Gastos del flete')
  const reopened = group(page, 'Gasto 1')
  await expect(reopened.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('parts')
  await expect(reopened.getByLabel('Monto del gasto', { exact: true })).toHaveValue('20.500')

  // Borrado desde la fila condensada: ConfirmDialog, confirmación y total actualizado.
  await reopened.getByRole('button', { name: 'Eliminar gasto 1', exact: true }).click()
  const confirmation = page.getByRole('dialog')
  await expect(confirmation).toHaveAccessibleName('¿Eliminar Gasto 1?')
  await confirmation.getByRole('button', { name: 'Sí, eliminar gasto', exact: true }).click()
  await expect(confirmation).toBeHidden()
  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(0)
  await expect(card(page, 'Gastos del flete').getByText('$0', { exact: true })).toBeVisible()

  await main(page).getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL('/fletes')
  await page.goto('/fletes/con-registros/editar')
  await expect(page).toHaveURL(/\/fletes\/con-registros\/editar$/)

  // Al reabrir, el gasto borrado ya no está: queda solo la fila vacía que el formulario ofrece
  // para anotar uno nuevo.
  await selectTripTab(page, 'Gastos del flete')
  const remaining = group(page, 'Gasto 1')
  const emptyCategory = remaining.getByLabel('Categoría del gasto', { exact: true })
  await expect(emptyCategory).toHaveValue('')
  await expect(emptyCategory.locator('option:checked')).toHaveText('Selecciona una categoría')
  await expect(emptyCategory.locator('option').first()).toBeDisabled()
  await expect(remaining.getByLabel('Monto del gasto', { exact: true })).toHaveValue('')
  await expect(card(page, 'Gastos del flete').getByText('$0', { exact: true })).toBeVisible()
})
