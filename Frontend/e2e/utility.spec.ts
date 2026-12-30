import {
  E2E_ADMIN_USER,
  expect,
  loginViaApi,
  shareSessionCookie,
  test,
  type Page,
} from './fixtures'
import {
  boxOf,
  currentMonthDate,
  installClock,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
} from './support'
import { seedTripsViaApi } from './apiTrips'

/**
 * T14 (S13): sección «Utilidad».
 *
 * Cubre el acceso desde Inicio y la barra de escritorio, el mes local actual por defecto, las
 * tarjetas del mes, el detalle por flete, los fletes pendientes fuera de totales con alerta roja,
 * la agrupación por fecha de entrega aunque el gasto tenga fecha de otro mes, la sección
 * `Sin fecha`, el cambio de mes, el mes vacío, móvil/escritorio y la propiedad por usuario.
 */

const summaryRegion = (page: Page) =>
  page.getByRole('main').getByRole('region', { name: 'Resumen de utilidad' })

const detailRegion = (page: Page) =>
  page.getByRole('main').getByRole('region', { name: 'Detalle por flete' })

const sinFechaRegion = (page: Page) =>
  page.getByRole('main').getByRole('region', { name: 'Sin fecha' })

const summaryRow = (page: Page, label: string) =>
  summaryRegion(page).locator('dl > div').filter({ hasText: label })

const detailCard = (page: Page, route: string) =>
  page.getByRole('main').getByRole('article', { name: `Flete ${route}` })

const expectSummary = async (
  page: Page,
  values: readonly (readonly [string, string])[],
) => {
  for (const [label, amount] of values) {
    const row = summaryRow(page, label)
    await expect(row.getByText(label, { exact: true })).toBeVisible()
    await expect(row.getByText(amount, { exact: true })).toBeVisible()
  }
}

test('en móvil se navega desde Inicio a Utilidad con el mes actual, totales, detalle, pendientes, gasto de otro mes y Sin fecha', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-diciembre',
        date: '2026-12-01',
        deliveryDate: '2026-12-10',
        origin: 'Maipú',
        destination: 'Rancagua',
        product: 'Asfalto',
        freightValue: 1000000,
        fuelLoads: [
          { id: 'carga-1', odometer: 1000, liters: 40, amount: 150000, paymentMethod: 'cash' },
          { id: 'carga-2', odometer: 1200, liters: 20, amount: 50000, paymentMethod: 'shell' },
        ],
        advances: [
          {
            id: 'abono-1',
            date: '2026-12-08',
            concept: 'Abono',
            amount: 100000,
            category: 'toll',
          },
        ],
      }),
      seedTrip({
        id: 'flete-pendiente',
        date: '2026-12-11',
        deliveryDate: '2026-12-12',
        origin: 'Pendiente',
        destination: 'Sur',
        freightValue: null,
        fuelLoads: [
          { id: 'carga-pendiente', odometer: 2000, liters: 80, amount: 500000, paymentMethod: 'cash' },
        ],
      }),
      seedTrip({
        id: 'flete-noviembre',
        date: '2026-11-01',
        deliveryDate: '2026-11-20',
        origin: 'Noviembre',
        destination: 'Sur',
        freightValue: 2000000,
        fuelLoads: [
          { id: 'carga-nov', odometer: 3000, liters: 30, amount: 100000, paymentMethod: 'cash' },
        ],
      }),
      seedTrip({
        id: 'flete-sin-fecha',
        date: '2026-12-01',
        deliveryDate: null,
        origin: 'Sin',
        destination: 'Fecha',
        freightValue: 500000,
        fuelLoads: [
          { id: 'carga-sin-fecha', odometer: 4000, liters: 20, amount: 50000, paymentMethod: 'cash' },
        ],
      }),
      seedTrip({
        id: 'flete-sin-fecha-pendiente',
        date: '2026-12-01',
        deliveryDate: null,
        origin: 'SinFecha',
        destination: 'SinValor',
        freightValue: null,
      }),
    ],
    [
      seedExpense({
        id: 'peaje-otro-mes',
        tripId: 'flete-diciembre',
        date: '2026-11-20',
        concept: 'Peaje noviembre',
        amount: 30000,
        category: 'toll',
      }),
      seedExpense({
        id: 'lavado-diciembre',
        tripId: 'flete-diciembre',
        date: '2026-12-02',
        concept: 'Lavado',
        amount: 20000,
        category: 'other',
      }),
    ],
  )

  await page.goto('/')
  const homeLink = page.getByRole('main').getByRole('link', { name: 'Utilidad', exact: true })
  await expect(homeLink).toBeVisible()
  await expect(homeLink).toHaveAttribute('href', '/utilidad')
  expect((await boxOf(homeLink)).height).toBeGreaterThanOrEqual(48)
  await homeLink.click()
  await expect(page).toHaveURL('/utilidad')

  const monthInput = page.getByLabel('Mes', { exact: true })
  await expect(monthInput).toHaveValue('2026-12')
  expect((await boxOf(monthInput)).height).toBeGreaterThanOrEqual(48)

  await expectSummary(page, [
    ['Valor de fletes', '$1.000.000'],
    ['Arriendo de rampla', '$130.000'],
    ['Comisión', '$87.000'],
    ['Gastos reales', '$250.000'],
    ['Utilidad', '$533.000'],
  ])

  // El flete válido del mes muestra su desglose; los abonos no se restan de la utilidad.
  const decemberCard = detailCard(page, 'Maipú → Rancagua')
  await expect(decemberCard).toBeVisible()
  for (const text of [
    'Valor del flete',
    '$1.000.000',
    'Arriendo de rampla (13%)',
    '$130.000',
    'Comisión (10%)',
    '$87.000',
    'Gastos reales',
    '$250.000',
    'Utilidad',
    '$533.000',
  ]) {
    await expect(decemberCard).toContainText(text)
  }

  // El flete sin valor queda visible y pendiente, con alerta roja, pero fuera de los totales.
  const pendingCard = detailCard(page, 'Pendiente → Sur')
  await expect(pendingCard).toBeVisible()
  const pendingAlert = pendingCard.getByLabel('Datos obligatorios faltantes')
  await expect(pendingAlert).toBeVisible()
  await expect(pendingAlert).toHaveClass(/bg-red-50/)
  await expect(pendingAlert.getByText('Valor del flete', { exact: true })).toBeVisible()
  await expect(pendingAlert.getByText('Falta especificar', { exact: true })).toBeVisible()
  await expect(pendingCard).toContainText('$500.000')
  await expect(summaryRegion(page)).not.toContainText('$750.000')

  // Otros meses y Sin fecha quedan fuera de los totales mensuales.
  await expect(detailRegion(page)).not.toContainText('Noviembre → Sur')
  await expect(summaryRegion(page)).not.toContainText('$2.000.000')
  await expect(summaryRegion(page)).not.toContainText('$500.000')

  const sinFecha = sinFechaRegion(page)
  await expect(sinFecha).toBeVisible()
  await expect(sinFecha.getByRole('heading', { level: 2, name: 'Sin fecha' })).toBeVisible()
  const undatedCard = sinFecha.getByRole('article', { name: 'Flete Sin → Fecha' })
  await expect(undatedCard).toBeVisible()
  await expect(undatedCard).toContainText('$500.000')
  await expect(undatedCard).toContainText('$341.500')
  const undatedPending = sinFecha.getByRole('article', { name: 'Flete SinFecha → SinValor' })
  await expect(undatedPending.getByLabel('Datos obligatorios faltantes')).toBeVisible()
  await expect(
    undatedPending.getByText('Falta especificar', { exact: true }),
  ).toBeVisible()

  const screenBox = await boxOf(
    page.getByRole('main').getByRole('region', { name: 'Utilidad', exact: true }),
  )
  expect(screenBox.x).toBeGreaterThanOrEqual(0)
  expect(screenBox.x + screenBox.width).toBeLessThanOrEqual(390)
})

test('en escritorio la barra superior marca Utilidad y el selector cambia los totales y el detalle al mes de entrega', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-diciembre',
        date: '2026-12-01',
        deliveryDate: '2026-12-05',
        origin: 'Santiago',
        destination: 'Rancagua',
        freightValue: 1000000,
        fuelLoads: [
          { id: 'carga-dic', odometer: 1000, liters: 40, amount: 200000, paymentMethod: 'cash' },
        ],
      }),
      seedTrip({
        id: 'flete-noviembre',
        date: '2026-11-01',
        deliveryDate: '2026-11-25',
        origin: 'Maipú',
        destination: 'Talca',
        freightValue: 2000000,
        fuelLoads: [
          { id: 'carga-nov', odometer: 2000, liters: 30, amount: 100000, paymentMethod: 'shell' },
        ],
      }),
      seedTrip({
        id: 'flete-sin-fecha',
        date: '2026-12-01',
        deliveryDate: null,
        origin: 'Sin',
        destination: 'Fecha',
        freightValue: 500000,
      }),
    ],
    [
      seedExpense({
        id: 'peaje-diciembre-en-noviembre',
        tripId: 'flete-diciembre',
        date: '2026-11-20',
        concept: 'Peaje de diciembre',
        amount: 50000,
        category: 'toll',
      }),
      seedExpense({
        id: 'otro-noviembre-en-diciembre',
        tripId: 'flete-noviembre',
        date: '2026-12-04',
        concept: 'Lavado de noviembre',
        amount: 50000,
        category: 'other',
      }),
    ],
  )

  await page.goto('/')
  const nav = page.getByRole('navigation', { name: 'Navegación principal' })
  const navUtility = nav.getByRole('link', { name: 'Utilidad', exact: true })
  await expect(navUtility).toBeVisible()
  await navUtility.click()
  await expect(page).toHaveURL('/utilidad')
  await expect(navUtility).toHaveAttribute('aria-current', 'page')
  await expect(navUtility).toHaveClass(/bg-blue-50/)
  await expect(navUtility).toHaveClass(/text-blue-700/)
  await expect(page.getByRole('heading', { level: 1, name: 'Utilidad' })).toBeVisible()

  await expect(page.getByLabel('Mes', { exact: true })).toHaveValue('2026-12')
  await expectSummary(page, [
    ['Valor de fletes', '$1.000.000'],
    ['Arriendo de rampla', '$130.000'],
    ['Comisión', '$87.000'],
    ['Gastos reales', '$250.000'],
    ['Utilidad', '$533.000'],
  ])
  await expect(detailCard(page, 'Santiago → Rancagua')).toBeVisible()
  await expect(detailRegion(page)).not.toContainText('Maipú → Talca')
  await expect(detailRegion(page)).not.toContainText('Sin → Fecha')
  await expect(sinFechaRegion(page)).toContainText('Sin → Fecha')

  const screenBox = await boxOf(
    page.getByRole('main').getByRole('region', { name: 'Utilidad', exact: true }),
  )
  expect(screenBox.x).toBeGreaterThan(0)
  expect(screenBox.width).toBeGreaterThan(600)
  expect(screenBox.x + screenBox.width).toBeLessThanOrEqual(1440)

  // Noviembre agrupa el gasto con fecha de diciembre en el mes de entrega de su flete.
  await page.getByLabel('Mes', { exact: true }).fill('2026-11')
  await expectSummary(page, [
    ['Valor de fletes', '$2.000.000'],
    ['Arriendo de rampla', '$260.000'],
    ['Comisión', '$174.000'],
    ['Gastos reales', '$150.000'],
    ['Utilidad', '$1.416.000'],
  ])
  await expect(detailCard(page, 'Maipú → Talca')).toBeVisible()
  await expect(detailRegion(page)).not.toContainText('Santiago → Rancagua')
  await expect(summaryRegion(page)).not.toContainText('$533.000')
})

test('un mes sin fletes entregados muestra el estado vacío explícito y totales en cero', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'flete-diciembre',
      date: '2026-12-01',
      deliveryDate: '2026-12-10',
      origin: 'Maipú',
      destination: 'Rancagua',
      freightValue: 1000000,
    }),
  ])
  await page.goto('/utilidad')

  await page.getByLabel('Mes', { exact: true }).fill('2027-01')
  await expect(summaryRegion(page).getByText('$0', { exact: true })).toHaveCount(5)
  await expect(detailRegion(page).getByRole('status')).toHaveText(
    'No hay fletes entregados en este mes',
  )
  await expect(detailRegion(page).getByRole('article')).toHaveCount(0)
  await expect(detailRegion(page)).not.toContainText('Maipú → Rancagua')
})

test('el administrador solo ve en Utilidad su propia flota', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedTripsViaApi(request, [
    seedTrip({
      id: 'flete-conductor',
      date: currentMonthDate,
      deliveryDate: '2026-12-10',
      origin: 'Maipú',
      destination: 'Rancagua',
      freightValue: 1000000,
    }),
  ])
  await loginViaApi(request, E2E_ADMIN_USER)
  await seedTripsViaApi(request, [
    seedTrip({
      id: 'flete-admin',
      date: currentMonthDate,
      deliveryDate: '2026-12-11',
      origin: 'Valparaíso',
      destination: 'Santiago',
      freightValue: 2000000,
    }),
  ])
  await shareSessionCookie(request, page.context())
  await installClock(page)
  await page.goto('/utilidad')

  await expectSummary(page, [
    ['Valor de fletes', '$2.000.000'],
    ['Arriendo de rampla', '$260.000'],
    ['Comisión', '$174.000'],
    ['Gastos reales', '$0'],
    ['Utilidad', '$1.566.000'],
  ])
  await expect(detailCard(page, 'Valparaíso → Santiago')).toBeVisible()
  await expect(summaryRegion(page)).not.toContainText('$1.000.000')
  await expect(detailRegion(page)).not.toContainText('Maipú → Rancagua')
})
