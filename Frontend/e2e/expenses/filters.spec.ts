import {
  E2E_ADMIN_USER,
  expect,
  loginViaApi,
  shareSessionCookie,
  test,
  type APIRequestContext,
  type Page,
} from '../fixtures'
import { seedExpensesViaApi } from '../apiExpenses'
import { seedTripsViaApi, trashTripViaApi } from '../apiTrips'
import {
  installClock,
  mainRows,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
} from '../support'

/**
 * «Mis gastos» — filtros combinables (S10).
 *
 * Cubre el comportamiento por defecto (mes calendario actual documentado en pantalla), la
 * combinación de rango de fechas inclusivo, búsqueda de categoría y método de pago, los totales y
 * litros filtrados, «Limpiar filtros», el estado sin resultados, la base de fechas por
 * entrega del flete, los gastos de fletes en papelera o terminados y el aislamiento por usuario.
 */

const seedFilterData = async (
  page: Page,
  request: APIRequestContext,
): Promise<void> => {
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-a',
        date: '2026-11-20',
        deliveryDate: '2026-12-10',
        origin: 'Santiago',
        destination: 'Temuco',
        fuelLoads: [
          { id: 'c1', odometer: 120100, liters: 60, amount: 50000, paymentMethod: 'cash' },
          { id: 'c2', odometer: 120400, liters: 40, amount: 30000, paymentMethod: 'shell' },
        ],
        advances: [
          {
            id: 'abono-a',
            date: '2026-12-02',
            concept: 'Abono',
            amount: 100000,
            category: 'toll',
          },
        ],
      }),
      seedTrip({
        id: 'flete-b',
        date: '2026-12-12',
        deliveryDate: '2026-11-30',
        origin: 'Rancagua',
        destination: 'Talca',
        fuelLoads: [
          { id: 'c4', odometer: 130100, liters: 200, amount: 90000, paymentMethod: 'copec' },
        ],
        advances: [
          {
            id: 'abono-b',
            date: '2026-11-30',
            concept: 'Abono',
            amount: 70000,
            category: 'toll',
          },
        ],
      }),
      seedTrip({
        id: 'flete-c',
        date: '2026-12-05',
        deliveryDate: null,
        origin: 'Valparaíso',
        destination: 'Santiago',
        fuelLoads: [
          { id: 'c5', odometer: 140100, liters: 500, amount: 1000, paymentMethod: 'cash' },
        ],
      }),
    ],
    [
      seedExpense({
        id: 'e-peaje',
        tripId: 'flete-a',
        date: '',
        concept: 'Peaje Angostura',
        amount: 18400,
        category: 'toll',
      }),
      seedExpense({
        id: 'e-colacion',
        tripId: 'flete-a',
        date: '2026-12-12',
        concept: 'Colación',
        amount: 9500,
        category: 'food',
      }),
      seedExpense({
        id: 'e-lavado',
        tripId: 'flete-a',
        date: '2026-12-01',
        concept: 'Lavado',
        amount: 12000,
        category: 'parts',
      }),
      seedExpense({
        id: 'e-peaje-nov',
        tripId: 'flete-b',
        date: '',
        concept: 'Peaje noviembre',
        amount: 7000,
        category: 'toll',
      }),
    ],
  )
}

test('los filtros combinables recortan lista, totales y litros, y Limpiar filtros vuelve al mes actual', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedFilterData(page, request)
  await page.goto('/gastos')

  const rows = mainRows(page)
  const filters = page.getByRole('group', { name: 'Filtrar gastos' })
  const from = filters.getByLabel('Desde', { exact: true })
  const to = filters.getByLabel('Hasta', { exact: true })
  const query = filters.getByLabel('Categoría', { exact: true })
  const method = filters.getByLabel('Método de pago', { exact: true })
  const clear = filters.getByRole('button', { name: 'Limpiar filtros', exact: true })
  const summary = page.getByRole('complementary', { name: 'Resumen mensual' })
  const detail = page.getByRole('region', { name: 'Detalle de gastos' })
  const pager = page.getByRole('group', { name: 'Paginación de Movimientos registrados' })

  // Por defecto se muestra el mes calendario actual completo; los demás períodos, los sin fecha y
  // las cargas de crédito quedan fuera. La copia de la pantalla lo documenta. En escritorio el
  // listado muestra 6 filas por página, así que los 4 movimientos del mes caben completos.
  await expect(rows).toHaveCount(4)
  await expect(pager).toHaveCount(0)
  await expect(detail.getByText('4 registros', { exact: true })).toBeVisible()
  await expect(from).toHaveValue('2026-12-01')
  await expect(to).toHaveValue('2026-12-31')
  await expect(
    page.getByText('Mostrando movimientos de diciembre de 2026.', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByText(/El rango de fechas incluye ambos días; sin rango se muestran también/),
  ).toBeVisible()
  await expect(
    page.getByText(
      'Resumen de combustible y gastos por categoría asociados a tus fletes de diciembre de 2026.',
      { exact: true },
    ),
  ).toBeVisible()
  await expect(clear).toBeDisabled()
  await expect(rows.getByText('Diésel', { exact: true })).toHaveCount(1)
  await expect(rows.getByText('Peajes', { exact: true })).toHaveCount(1)
  await expect(rows.getByText('Alimentación', { exact: true })).toBeVisible()
  await expect(rows.filter({ hasText: 'Shell (crédito)' })).toHaveCount(0)
  await expect(rows.filter({ hasText: 'Copec (crédito)' })).toHaveCount(0)

  await expect(method.locator('option')).toHaveText([
    'Todos los métodos',
    'Efectivo',
    'Falta especificar',
  ])
  await expect(summary.getByText('Total gastado este mes', { exact: true })).toBeVisible()
  await expect(summary.getByText('$89.900', { exact: true })).toBeVisible()
  await expect(summary.getByText('Abonos recibidos: $100.000', { exact: true })).toBeVisible()
  await expect(summary.getByText('Combustible (60 L)', { exact: true })).toBeVisible()
  await expect(summary.getByText('$50.000', { exact: true })).toBeVisible()
  await expect(summary.getByText('Gastos por categoría', { exact: true })).toBeVisible()
  await expect(summary.getByText('$39.900', { exact: true })).toBeVisible()

  // Rango inclusivo 01-12 al 10-12: entran la carga en efectivo y gastos de ambos bordes; sale el 12-12.
  await from.fill('2026-12-01')
  await to.fill('2026-12-10')
  await expect(rows).toHaveCount(3)
  await expect(pager).toHaveCount(0)
  await expect(rows.getByText('Alimentación', { exact: true })).toHaveCount(0)
  await expect(
    page.getByText('Mostrando movimientos del 01-12-2026 al 10-12-2026.', { exact: true }),
  ).toBeVisible()
  const filteredSummary = page.getByRole('complementary', {
    name: 'Resumen de gastos filtrados',
  })
  await expect(filteredSummary.getByText('Total gastado con filtros', { exact: true })).toBeVisible()
  await expect(filteredSummary.getByText('$80.400', { exact: true })).toBeVisible()
  await expect(filteredSummary.getByText('Combustible (60 L)', { exact: true })).toBeVisible()
  await expect(filteredSummary.getByText('$50.000', { exact: true })).toBeVisible()
  await expect(clear).toBeEnabled()

  // Se combina con el método de pago: solo la carga en efectivo del rango.
  await method.selectOption({ label: 'Efectivo' })
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Diésel')
  await expect(rows.first()).toContainText('Efectivo')
  await expect(filteredSummary.getByText('$50.000', { exact: true }).first()).toBeVisible()
  await expect(filteredSummary.getByText('Combustible (60 L)', { exact: true })).toBeVisible()
  await expect(filteredSummary.getByText('Abonos recibidos: $100.000', { exact: true })).toBeVisible()

  // Se combina con texto: «combustible» encuentra la categoría; «peaje» con Efectivo no hay.
  await query.fill('combustible')
  await expect(rows).toHaveCount(1)
  await query.fill('peaje')
  await expect(rows).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveText(
    'No hay movimientos que coincidan con este filtro.',
  )

  // «Falta especificar» no ofrece cargas de crédito y aquí no hay cargas sin método.
  await clear.click()
  await method.selectOption({ label: 'Falta especificar' })
  await expect(rows).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveText(
    'No hay movimientos que coincidan con este filtro.',
  )

  // Limpiar filtros restablece los valores por defecto del mes actual.
  await clear.click()
  await expect(from).toHaveValue('2026-12-01')
  await expect(to).toHaveValue('2026-12-31')
  await expect(query).toHaveValue('')
  await expect(method).toHaveValue('all')
  await expect(clear).toBeDisabled()
  await expect(rows).toHaveCount(4)
  await expect(pager).toHaveCount(0)
  await expect(detail.getByText('4 registros', { exact: true })).toBeVisible()
  await expect(summary.getByText('$89.900', { exact: true })).toBeVisible()
  await expect(summary.getByText('Combustible (60 L)', { exact: true })).toBeVisible()
})

test('el rango usa la fecha de entrega, incluye ambos bordes y sin rango lista también los sin fecha', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedFilterData(page, request)
  await page.goto('/gastos')

  const rows = mainRows(page)
  const filters = page.getByRole('group', { name: 'Filtrar gastos' })
  const from = filters.getByLabel('Desde', { exact: true })
  const to = filters.getByLabel('Hasta', { exact: true })
  const summary = page.getByRole('complementary', { name: 'Resumen de gastos filtrados' })
  const detail = page.getByRole('region', { name: 'Detalle de gastos' })
  const pager = page.getByRole('group', { name: 'Paginación de Movimientos registrados' })

  // Solo el 10-12: la carga en efectivo y el peaje que hereda la entrega del flete A.
  await from.fill('2026-12-10')
  await to.fill('2026-12-10')
  await expect(rows).toHaveCount(2)
  await expect(pager).toHaveCount(0)
  await expect(rows.getByText('Peajes', { exact: true })).toBeVisible()
  await expect(rows.getByText('Repuestos', { exact: true })).toHaveCount(0)
  await expect(rows.getByText('Alimentación', { exact: true })).toHaveCount(0)
  await expect(summary.getByText('$68.400', { exact: true })).toBeVisible()
  await expect(summary.getByText('Abonos recibidos: $0', { exact: true })).toBeVisible()

  // Solo el 30-11: es la entrega del flete B; su carga Copec de crédito queda excluida.
  await from.fill('2026-11-30')
  await to.fill('2026-11-30')
  await expect(rows).toHaveCount(1)
  await expect(rows.getByText('Peajes', { exact: true })).toBeVisible()
  await expect(rows.filter({ hasText: 'Copec' })).toHaveCount(0)
  const totalSpent = summary
    .getByText('Total gastado con filtros', { exact: true })
    .locator('..')
  await expect(totalSpent.getByText('$7.000', { exact: true })).toBeVisible()
  await expect(summary.getByText('Combustible (0 L)', { exact: true })).toBeVisible()
  await expect(summary.getByText('Abonos recibidos: $70.000', { exact: true })).toBeVisible()

  // Sin rango se listan todos los movimientos con fecha, también los sin fecha de entrega, pero
  // nunca las cargas de crédito. Son 6 movimientos y caben en una página de escritorio.
  await from.fill('')
  await to.fill('')
  await expect(
    page.getByText('Mostrando todos los movimientos.', { exact: true }),
  ).toBeVisible()
  await expect(rows).toHaveCount(6)
  await expect(pager).toHaveCount(0)
  await expect(detail.getByText('6 registros', { exact: true })).toBeVisible()
  await expect(rows.getByText('Diésel', { exact: true })).toHaveCount(2)
  await expect(rows.filter({ hasText: 'Shell (crédito)' })).toHaveCount(0)
  await expect(rows.filter({ hasText: 'Copec (crédito)' })).toHaveCount(0)
  await expect(summary.getByText('$97.900', { exact: true })).toBeVisible()
  await expect(summary.getByText('Combustible (560 L)', { exact: true })).toBeVisible()
  await expect(summary.getByText('Abonos recibidos: $170.000', { exact: true })).toBeVisible()
})

test('los gastos de fletes en papelera no aparecen y los de un flete terminado sí, bloqueados', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-papelera',
        date: '2026-12-14',
        deliveryDate: '2026-12-14',
        origin: 'Maipú',
        destination: 'Rancagua',
      }),
      seedTrip({
        id: 'flete-terminado',
        date: '2026-12-10',
        deliveryDate: '2026-12-10',
        freightValue: 1000000,
        origin: 'Santiago',
        destination: 'Talca',
      }),
    ],
    [
      seedExpense({
        id: 'gasto-papelera',
        tripId: 'flete-papelera',
        date: '2026-12-14',
        concept: 'Peaje papelera',
        amount: 5000,
        category: 'toll',
      }),
      seedExpense({
        id: 'gasto-terminado',
        tripId: 'flete-terminado',
        date: '2026-12-10',
        concept: 'Peaje terminado',
        amount: 6000,
        category: 'toll',
      }),
    ],
  )
  await trashTripViaApi(request, 'flete-papelera')
  const finishResponse = await request.put('/trips/flete-terminado/finished', {
    data: { finished: true },
  })
  expect(finishResponse.status()).toBe(200)

  await page.goto('/gastos')
  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Peajes')
  await expect(rows.first()).toContainText('Flete terminado: solo lectura')
  await expect(page.getByText('Peajes', { exact: true })).toHaveCount(1)
  const summary = page.getByRole('complementary', { name: 'Resumen mensual' })
  await expect(summary.getByText('$6.000', { exact: true }).first()).toBeVisible()
})

test('cada usuario ve solo sus propios gastos en Mis gastos', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installClock(page)
  await seedTripsViaApi(request, [
    seedTrip({
      id: 'flete-conductor',
      date: '2026-12-10',
      deliveryDate: '2026-12-10',
      origin: 'Maipú',
      destination: 'Rancagua',
    }),
  ])
  await seedExpensesViaApi(request, [
    seedExpense({
      id: 'gasto-conductor',
      tripId: 'flete-conductor',
      date: '2026-12-10',
      concept: 'Peaje conductor',
      amount: 4000,
      category: 'toll',
    }),
  ])

  await loginViaApi(request, E2E_ADMIN_USER)
  await seedTripsViaApi(request, [
    seedTrip({
      id: 'flete-admin',
      date: '2026-12-11',
      deliveryDate: '2026-12-11',
      origin: 'Valparaíso',
      destination: 'Santiago',
    }),
  ])
  await seedExpensesViaApi(request, [
    seedExpense({
      id: 'gasto-admin',
      tripId: 'flete-admin',
      date: '2026-12-11',
      concept: 'Peaje admin',
      amount: 6000,
      category: 'toll',
    }),
  ])
  await shareSessionCookie(request, page.context())

  await page.goto('/gastos')
  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Peajes')
  await expect(page.getByText('Peajes', { exact: true })).toHaveCount(1)
  const summary = page.getByRole('complementary', { name: 'Resumen mensual' })
  await expect(summary.getByText('$6.000', { exact: true }).first()).toBeVisible()
})
