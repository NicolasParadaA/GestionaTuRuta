import { expect, test, type Page } from '../fixtures'
import {
  card,
  group,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
  selectTripTab,
} from '../support'

/**
 * T6 — Editor de flete con registros: layout y responsive (S2, S6, S7, S9, S10).
 *
 * Cubre las tarjetas expandidas en móvil con sus totales y etiquetas del mockup 3b, las filas
 * condensadas de escritorio con título `Gasto/Abono N · DD-MM-YYYY` y sus `aria-label`, los
 * botones de agregar por breakpoint, las fechas de solo lectura y el respaldo cuando no existe
 * `window.matchMedia`. El reloj se fija en diciembre de 2026 para que cualquier fecha visible sea
 * estable.
 *
 * El flete, sus cargas, sus abonos y sus gastos se siembran por la API. Las pruebas reabren la ruta
 * directa del editor sobre ese flete de la API.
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

test('en móvil las tarjetas con registros muestran totales, etiquetas del mockup y fechas readonly', async ({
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
        fuelLoads: [
          { id: 'carga-1', odometer: 148410, liters: 95, amount: 102600, paymentMethod: 'cash' },
          { id: 'carga-2', odometer: null, liters: null, amount: null, paymentMethod: null },
        ],
        advances: [
          {
            id: 'abono-1',
            date: '',
            concept: 'Peaje y petróleo',
            amount: 150000,
            category: 'other',
          },
          {
            id: 'abono-2',
            date: '',
            concept: 'Sin monto',
            amount: null,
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
        concept: 'Peaje Angostura',
        amount: 18400,
        category: 'toll',
        needsReview: false,
      }),
      seedExpense({
        id: 'gasto-2',
        tripId: 'con-registros',
        date: '',
        concept: 'Estacionamiento',
        amount: null,
        category: 'toll',
        needsReview: false,
      }),
    ],
  )

  await page.goto('/fletes/con-registros/editar')

  await selectTripTab(page, 'Combustible y odómetro')
  // Los montos nulos suman cero: 102.600 + 0.
  const fuelCard = card(page, 'Combustible y odómetro')
  await expect(fuelCard.getByText('$102.600', { exact: true })).toBeVisible()

  const load = group(page, 'Carga 1')
  await expect(load.getByLabel('Odómetro carga (km)', { exact: true })).toHaveValue('148.410')
  await expect(load.getByLabel('Litros', { exact: true })).toHaveValue('95,00')
  await expect(load.getByLabel('Monto de combustible (CLP)', { exact: true })).toHaveValue(
    '102.600',
  )
  await expect(load.getByRole('button', { name: 'Eliminar carga 1', exact: true })).toBeVisible()
  await expect(
    fuelCard.getByRole('button', { name: 'Agregar otra carga', exact: true }),
  ).toBeVisible()

  await selectTripTab(page, 'Gastos del flete')
  const expensesCard = card(page, 'Gastos del flete')
  await expect(expensesCard.getByText('$18.400', { exact: true })).toBeVisible()
  const expense = group(page, 'Gasto 1')
  const expenseDate = expense.getByLabel('Fecha del gasto', { exact: true })
  await expect(expenseDate).toHaveValue('15-12-2026')
  await expect(expenseDate).toHaveAttribute('readonly', '')
  await expect(expense.getByText('Categoría del gasto', { exact: true })).toBeVisible()
  await expect(expense.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('toll')
  await expect(expense.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('18.400')
  await expect(expense.getByRole('button', { name: 'Eliminar gasto 1', exact: true })).toBeVisible()
  await expect(
    group(page, 'Gasto 2').getByLabel('Monto del gasto (CLP)', { exact: true }),
  ).toHaveValue('')
  await expect(
    expensesCard.getByRole('button', { name: 'Agregar otro gasto', exact: true }),
  ).toBeVisible()

  await selectTripTab(page, 'Abonos del flete')
  const advancesCard = card(page, 'Abonos')
  await expect(advancesCard.getByText('$150.000', { exact: true })).toBeVisible()
  const advance = group(page, 'Abono 1')
  const advanceDate = advance.getByLabel('Fecha del abono', { exact: true })
  await expect(advanceDate).toHaveValue('15-12-2026')
  await expect(advanceDate).toHaveAttribute('readonly', '')
  await expect(advance.getByText('Categoría del abono', { exact: true })).toBeVisible()
  await expect(advance.getByLabel('Categoría del abono', { exact: true })).toHaveValue('other')
  await expect(
    advance.getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveValue('Peaje y petróleo')
  await expect(advance.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('150.000')
  await expect(advance.getByRole('button', { name: 'Eliminar abono 1', exact: true })).toBeVisible()
  await expect(
    advancesCard.getByRole('button', { name: 'Agregar otro abono', exact: true }),
  ).toBeVisible()

  // En móvil no se muestran los textos de escritorio.
  await expect(main(page).getByRole('button', { name: 'Agregar gasto', exact: true })).toHaveCount(0)
  await expect(main(page).getByRole('button', { name: 'Agregar abono', exact: true })).toHaveCount(0)
})

test('en escritorio las filas de Gasto y Abono son condensadas con título, aria-label y fecha cómoda', async ({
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
        advances: [
          {
            id: 'abono-1',
            date: '',
            concept: 'Peaje y petróleo',
            amount: 150000,
            category: 'other',
          },
          {
            id: 'abono-2',
            date: '2026-12-13',
            concept: 'Alimentación',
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
        concept: 'Peaje Angostura',
        amount: 18400,
        category: 'toll',
        needsReview: false,
      }),
      seedExpense({
        id: 'gasto-2',
        tripId: 'con-registros',
        date: '2026-12-10',
        concept: 'Estacionamiento',
        amount: 12000,
        category: 'toll',
        needsReview: false,
      }),
    ],
  )

  await page.goto('/fletes/con-registros/editar')

  await selectTripTab(page, 'Combustible y odómetro')
  await expect(
    card(page, 'Combustible y odómetro').getByText('$102.600', { exact: true }),
  ).toBeVisible()

  await selectTripTab(page, 'Gastos del flete')
  await expect(card(page, 'Gastos del flete').getByText('$30.400', { exact: true })).toBeVisible()
  const firstExpense = group(page, 'Gasto 1')
  await expect(firstExpense.getByText('Gasto 1 · 15-12-2026', { exact: true })).toBeVisible()
  const deleteExpense = firstExpense.getByRole('button', { name: 'Eliminar gasto 1', exact: true })
  await expect(deleteExpense).toHaveAttribute('aria-label', 'Eliminar gasto 1')
  const category = firstExpense.getByLabel('Categoría del gasto', { exact: true })
  await expect(category).toHaveValue('toll')
  const expenseAmount = firstExpense.getByLabel('Monto del gasto', { exact: true })
  await expect(expenseAmount).toHaveValue('18.400')
  await expect(expenseAmount).toHaveAttribute('aria-label', 'Monto del gasto')
  await expect(firstExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveCount(0)

  const secondExpense = group(page, 'Gasto 2')
  await expect(secondExpense.getByText('Gasto 2 · 10-12-2026', { exact: true })).toBeVisible()
  await expect(secondExpense.getByLabel('Monto del gasto', { exact: true })).toHaveValue('12.000')
  await expect(main(page).getByRole('button', { name: 'Agregar gasto', exact: true })).toBeVisible()
  await expect(main(page).getByRole('button', { name: 'Agregar otro gasto', exact: true })).toHaveCount(0)

  await selectTripTab(page, 'Abonos del flete')
  await expect(card(page, 'Abonos').getByText('$190.000', { exact: true })).toBeVisible()
  const firstAdvance = group(page, 'Abono 1')
  await expect(firstAdvance.getByText('Abono 1 · 15-12-2026', { exact: true })).toBeVisible()
  const deleteAdvance = firstAdvance.getByRole('button', { name: 'Eliminar abono 1', exact: true })
  await expect(deleteAdvance).toHaveAttribute('aria-label', 'Eliminar abono 1')
  const advanceDescription = firstAdvance.getByLabel('Descripción del abono Otros', {
    exact: true,
  })
  await expect(advanceDescription).toHaveValue('Peaje y petróleo')
  await expect(advanceDescription).toHaveAttribute(
    'aria-label',
    'Descripción del abono Otros',
  )
  const received = firstAdvance.getByLabel('Monto recibido', { exact: true })
  await expect(received).toHaveValue('150.000')
  await expect(received).toHaveAttribute('aria-label', 'Monto recibido')
  await expect(firstAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveCount(0)

  const secondAdvance = group(page, 'Abono 2')
  await expect(secondAdvance.getByText('Abono 2 · 13-12-2026', { exact: true })).toBeVisible()
  await expect(secondAdvance.getByLabel('Monto recibido', { exact: true })).toHaveValue('40.000')
  await expect(main(page).getByRole('button', { name: 'Agregar abono', exact: true })).toBeVisible()
  await expect(main(page).getByRole('button', { name: 'Agregar otro abono', exact: true })).toHaveCount(0)

  // La fecha de entrega actualiza el título de los gastos sin fecha propia; la de inicio hace lo
  // mismo con los abonos sin fecha propia (S10). Las fechas guardadas no se tocan.
  await selectTripTab(page, 'Datos del flete')
  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-20')
  await selectTripTab(page, 'Abonos del flete')
  await expect(secondAdvance.getByText('Abono 2 · 13-12-2026', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Abono 1 · 20-12-2026', { exact: true })).toBeVisible()

  await selectTripTab(page, 'Datos del flete')
  await page.getByLabel('Fecha de entrega', { exact: true }).fill('2026-12-20')
  await selectTripTab(page, 'Gastos del flete')
  await expect(main(page).getByText('Gasto 1 · 20-12-2026', { exact: true })).toBeVisible()
  await expect(secondExpense.getByText('Gasto 2 · 10-12-2026', { exact: true })).toBeVisible()
})

test('sin window.matchMedia el formulario del flete cae al layout móvil sin romperse', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    Object.defineProperty(window, 'matchMedia', { value: undefined, configurable: true })
  })
  await seedApiTripsWithExpenses(
    page,
    request,
    [seedTrip(tripBase)],
    [
      seedExpense({
        id: 'gasto-1',
        tripId: 'con-registros',
        date: '',
        concept: 'Peaje',
        amount: 18400,
        category: 'toll',
        needsReview: false,
      }),
    ],
  )
  await page.goto('/fletes/con-registros/editar')

  // El snapshot seguro devuelve `false`: los gastos se dibujan con las etiquetas visibles de móvil.
  await selectTripTab(page, 'Gastos del flete')
  const expense = group(page, 'Gasto 1')
  await expect(expense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('15-12-2026')
  await expect(expense.getByText('Categoría del gasto', { exact: true })).toBeVisible()
  await expect(expense.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('toll')
  await expect(main(page).getByRole('button', { name: 'Agregar otro gasto', exact: true })).toBeVisible()
})
