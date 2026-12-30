import { expect, test, type Page } from './fixtures'
import {
  boxOf,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
} from './support'

/**
 * T13 (S12): gráfica de gastos del mes actual en Inicio.
 *
 * Cubre combustible agrupado por método (`Efectivo` y `Falta especificar`), la exclusión total de
 * las cargas de crédito (`Shell (crédito)` y `Copec (crédito)`), `Peajes`, `Otros` y total del
 * mes; la exclusión de meses anteriores y movimientos sin fecha; el estado vacío explícito; y la
 * visibilidad en móvil (390) y escritorio (1440). La carga histórica sin método se sirve por
 * intercepción de lectura porque la API actual ya no acepta cargas nuevas con método nulo.
 */

const expenseChart = (page: Page) =>
  page.getByRole('main').getByRole('region', { name: 'Gastos del mes' })

const listItemWith = (page: Page, label: string) =>
  expenseChart(page)
    .getByRole('list', { name: 'Gastos del mes por categoría' })
    .getByRole('listitem')
    .filter({ hasText: label })

const currentMonthSeeds = () => ({
  trips: [
    seedTrip({
      id: 'flete-diciembre',
      date: '2026-12-01',
      deliveryDate: '2026-12-10',
      origin: 'Santiago',
      destination: 'Rancagua',
      fuelLoads: [
        { id: 'carga-efectivo', odometer: 100000, liters: 40, amount: 30000, paymentMethod: 'cash' },
        { id: 'carga-shell', odometer: 100500, liters: 30, amount: 20000, paymentMethod: 'shell' },
        { id: 'carga-copec', odometer: 101000, liters: 20, amount: 10000, paymentMethod: 'copec' },
        {
          id: 'carga-sin-metodo',
          odometer: 101500,
          liters: 10,
          amount: 15000,
          paymentMethod: 'cash',
        },
      ],
    }),
    seedTrip({
      id: 'flete-noviembre',
      date: '2026-11-01',
      deliveryDate: '2026-11-20',
      origin: 'Maipú',
      destination: 'Talca',
      fuelLoads: [
        { id: 'carga-nov', odometer: 90000, liters: 80, amount: 99999, paymentMethod: 'cash' },
      ],
    }),
    seedTrip({
      id: 'flete-sin-fecha',
      date: '2026-12-01',
      deliveryDate: null,
      origin: 'Sin',
      destination: 'Fecha',
      fuelLoads: [
        { id: 'carga-sin-fecha', odometer: 110000, liters: 50, amount: 77777, paymentMethod: 'shell' },
      ],
    }),
  ],
  expenses: [
    seedExpense({
      id: 'peaje-diciembre',
      tripId: 'flete-diciembre',
      date: '2026-12-12',
      concept: 'Peaje',
      amount: 5000,
      category: 'toll',
    }),
    seedExpense({
      id: 'otro-diciembre',
      tripId: 'flete-diciembre',
      date: '',
      concept: 'Lavado',
      amount: 7000,
      category: 'other',
    }),
    seedExpense({
      id: 'peaje-noviembre',
      tripId: 'flete-noviembre',
      date: '2026-11-25',
      concept: 'Peaje noviembre',
      amount: 88888,
      category: 'toll',
    }),
    seedExpense({
      id: 'peaje-sin-fecha',
      tripId: 'flete-sin-fecha',
      date: '',
      concept: 'Peaje sin fecha',
      amount: 66666,
      category: 'toll',
    }),
  ],
})

/** Sirve la lectura de fletes con una carga histórica de método nulo sin cambiar la API. */
async function serveHistoricalMissingMethod(page: Page, loadId: string): Promise<void> {
  await page.route('**/trips', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue()
      return
    }
    const response = await route.fetch()
    const payload: unknown = await response.json()
    if (!Array.isArray(payload)) {
      await route.fulfill({ response, json: payload })
      return
    }
    const rewritten = payload.map((trip) => {
      if (typeof trip !== 'object' || trip === null) return trip
      const record = trip as Record<string, unknown>
      if (!Array.isArray(record['fuelLoads'])) return trip
      return {
        ...record,
        fuelLoads: record['fuelLoads'].map((raw) => {
          if (typeof raw !== 'object' || raw === null) return raw
          const load = raw as Record<string, unknown>
          return load['id'] === loadId ? { ...load, paymentMethod: null } : raw
        }),
      }
    })
    await route.fulfill({ response, json: rewritten })
  })
}

test('Inicio muestra en móvil la gráfica de gastos del mes con métodos y categorías, excluyendo créditos, otros meses y Sin fecha', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const seeds = currentMonthSeeds()
  await seedApiTripsWithExpenses(page, request, seeds.trips, seeds.expenses)
  await serveHistoricalMissingMethod(page, 'carga-sin-metodo')
  await page.goto('/')

  const chart = expenseChart(page)
  await expect(chart).toBeVisible()
  await expect(chart.getByRole('heading', { level: 2, name: 'Gastos del mes' })).toBeVisible()
  await expect(chart.getByText('Total del mes', { exact: true })).toBeVisible()
  await expect(chart.getByText('$57.000', { exact: true })).toBeVisible()

  const list = chart.getByRole('list', { name: 'Gastos del mes por categoría' })
  await expect(list.getByRole('listitem')).toHaveCount(4)

  const buckets = [
    ['Efectivo', '$30.000'],
    ['Falta especificar', '$15.000'],
    ['Peajes', '$5.000'],
    ['Otros', '$7.000'],
  ] as const
  for (const [label, amount] of buckets) {
    const item = listItemWith(page, label)
    await expect(item.getByText(label, { exact: true })).toBeVisible()
    await expect(item.getByText(amount, { exact: true })).toBeVisible()
    const bar = item.locator('[aria-hidden="true"] > div')
    await expect(bar).toHaveAttribute('style', /width: \d+%/)
  }
  // La barra mayor ocupa el ancho completo y las demás son proporcionales.
  await expect(listItemWith(page, 'Efectivo').locator('[aria-hidden="true"] > div')).toHaveAttribute(
    'style',
    /width: 100%/,
  )
  await expect(
    listItemWith(page, 'Falta especificar').locator('[aria-hidden="true"] > div'),
  ).toHaveAttribute('style', /width: 50%/)
  // Las cargas de crédito no participan de la gráfica de Inicio.
  await expect(chart).not.toContainText('Shell')
  await expect(chart).not.toContainText('Copec')
  await expect(chart).not.toContainText('$20.000')
  await expect(chart).not.toContainText('$10.000')

  // Noviembre y los movimientos sin fecha no participan del mes actual.
  await expect(chart).not.toContainText('$99.999')
  await expect(chart).not.toContainText('$88.888')
  await expect(chart).not.toContainText('$77.777')
  await expect(chart).not.toContainText('$66.666')

  const chartBox = await boxOf(chart)
  expect(chartBox.x).toBeGreaterThanOrEqual(0)
  expect(chartBox.x + chartBox.width).toBeLessThanOrEqual(390)
})

test('Inicio muestra el estado vacío explícito cuando el mes actual no tiene gastos', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-noviembre',
        date: '2026-11-01',
        deliveryDate: '2026-11-20',
        origin: 'Maipú',
        destination: 'Talca',
        fuelLoads: [
          { id: 'carga-nov', odometer: 90000, liters: 80, amount: 50000, paymentMethod: 'cash' },
        ],
      }),
    ],
  )
  await page.goto('/')

  const chart = expenseChart(page)
  await expect(chart).toBeVisible()
  await expect(chart.getByRole('heading', { level: 2, name: 'Gastos del mes' })).toBeVisible()
  await expect(chart.getByText('No hay gastos registrados este mes', { exact: true })).toBeVisible()
  await expect(chart.getByText('$0', { exact: true })).toBeVisible()
  await expect(chart.getByRole('list')).toHaveCount(0)
  await expect(chart).not.toContainText('Efectivo')
  await expect(chart).not.toContainText('$50.000')
})

test('Inicio muestra la gráfica de gastos del mes en escritorio con las barras y el total', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-escritorio',
        date: '2026-12-01',
        deliveryDate: '2026-12-10',
        origin: 'Santiago',
        destination: 'Rancagua',
        fuelLoads: [
          { id: 'carga-efectivo', odometer: 100000, liters: 40, amount: 50000, paymentMethod: 'cash' },
          { id: 'carga-shell', odometer: 100500, liters: 30, amount: 25000, paymentMethod: 'shell' },
          { id: 'carga-copec', odometer: 101000, liters: 20, amount: 15000, paymentMethod: 'copec' },
        ],
      }),
    ],
    [
      seedExpense({
        id: 'peaje-escritorio',
        tripId: 'flete-escritorio',
        date: '2026-12-12',
        concept: 'Peaje',
        amount: 10000,
        category: 'toll',
      }),
      seedExpense({
        id: 'otro-escritorio',
        tripId: 'flete-escritorio',
        date: '',
        concept: 'Lavado',
        amount: 5000,
        category: 'other',
      }),
    ],
  )
  await page.goto('/')

  const chart = expenseChart(page)
  await expect(chart).toBeVisible()
  await expect(chart.getByText('Total del mes', { exact: true })).toBeVisible()
  await expect(chart.getByText('$65.000', { exact: true })).toBeVisible()
  await expect(
    chart.getByRole('list', { name: 'Gastos del mes por categoría' }).getByRole('listitem'),
  ).toHaveCount(3)

  for (const [label, amount] of [
    ['Efectivo', '$50.000'],
    ['Peajes', '$10.000'],
    ['Otros', '$5.000'],
  ] as const) {
    const item = listItemWith(page, label)
    await expect(item.getByText(label, { exact: true })).toBeVisible()
    await expect(item.getByText(amount, { exact: true })).toBeVisible()
    await expect(item.locator('[aria-hidden="true"] > div')).toHaveAttribute(
      'style',
      /width: \d+%/,
    )
  }
  await expect(chart).not.toContainText('Shell')
  await expect(chart).not.toContainText('Copec')
  await expect(chart).not.toContainText('$25.000')
  await expect(chart).not.toContainText('$15.000')

  const chartBox = await boxOf(chart)
  expect(chartBox.x).toBeGreaterThan(0)
  expect(chartBox.width).toBeGreaterThan(600)
  expect(chartBox.x + chartBox.width).toBeLessThanOrEqual(1440)
})
