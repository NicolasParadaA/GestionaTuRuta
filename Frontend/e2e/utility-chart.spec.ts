import {
  expect,
  test,
  type APIRequestContext,
  type Locator,
  type Page,
} from './fixtures'
import { boxOf, seedApiTripsWithExpenses, seedTrip } from './support'

/**
 * T11 (S14/S15): «Resumen del mes» como protagonista de Utilidad y torta de distribución del valor
 * de fletes (arriendo de rampla, comisión, gastos reales y utilidad, sin sumar el bruto encima).
 *
 * Cubre la jerarquía y el mes integrado en el resumen, el reparto exacto 1.000.000 =
 * 130.000 + 87.000 + 200.000 + 583.000, los rótulos/montos/porcentajes siempre visibles, el
 * detalle al pasar el puntero por una porción, la leyenda de botones de teclado y toque de 48 px,
 * el cambio de mes con su estado vacío explícito, la pérdida sin torta y la ausencia de desborde
 * horizontal en móvil (390) y escritorio (1440).
 */

const summaryRegion = (page: Page) =>
  page.getByRole('main').getByRole('region', { name: 'Resumen de utilidad' })

const chartRegion = (page: Page) =>
  page.getByRole('main').getByRole('region', { name: 'Distribución del valor de los fletes' })

const detailRegion = (page: Page) =>
  page.getByRole('main').getByRole('region', { name: 'Detalle por flete' })

const chartLegend = (page: Page) =>
  chartRegion(page).getByRole('list', { name: 'Porciones de la distribución' })

const chartDetail = (page: Page) =>
  chartRegion(page).getByRole('status', { name: 'Detalle de la porción' })

const legendButton = (page: Page, label: string) =>
  chartLegend(page).getByRole('button', { name: new RegExp(`^${label}:`) })

const arcButton = (page: Page, label: string) =>
  chartRegion(page).locator('svg').getByRole('button', { name: new RegExp(`^${label}:`) })

const fontOf = (locator: Locator) =>
  locator.evaluate((element) => {
    const style = window.getComputedStyle(element)
    return {
      fontSize: Number.parseFloat(style.fontSize),
      fontWeight: Number(style.fontWeight),
    }
  })

const seedDistribution = async (page: Page, request: APIRequestContext) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'flete-distribucion',
      date: '2026-12-01',
      deliveryDate: '2026-12-10',
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'Asfalto',
      freightValue: 1000000,
      fuelLoads: [
        {
          id: 'carga-distribucion',
          odometer: 1000,
          liters: 100,
          amount: 200000,
          paymentMethod: 'cash',
        },
      ],
    }),
  ])
}

test('en escritorio el Resumen del mes encabeza Utilidad y la torta reparte el valor de fletes con detalle al pasar el puntero y con la leyenda de teclado', async ({
  page,
  request,
}) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedDistribution(page, request)
  await page.goto('/utilidad')

  const summary = summaryRegion(page)
  const chart = chartRegion(page)
  const detail = detailRegion(page)
  const summaryHeading = summary.getByRole('heading', { level: 2, name: 'Resumen del mes' })
  const detailHeading = detail.getByRole('heading', { level: 2, name: 'Detalle por flete' })
  await expect(summaryHeading).toBeVisible()
  await expect(detailHeading).toBeVisible()

  const monthInput = summary.getByLabel('Mes', { exact: true })
  await expect(monthInput).toBeVisible()
  await expect(monthInput).toHaveValue('2026-12')

  // El resumen mensual va primero y su título pesa más que el detalle secundario por flete.
  const [summaryBox, chartBox, detailBox, summaryFont, detailFont] = await Promise.all([
    boxOf(summary),
    boxOf(chart),
    boxOf(detail),
    fontOf(summaryHeading),
    fontOf(detailHeading),
  ])
  expect(summaryBox.y).toBeLessThan(chartBox.y)
  expect(chartBox.y).toBeLessThan(detailBox.y)
  expect(summaryFont.fontSize).toBeGreaterThan(detailFont.fontSize)

  await expect(summary).toContainText('$1.000.000')
  await expect(summary).toContainText('$130.000')
  await expect(summary).toContainText('$87.000')
  await expect(summary).toContainText('$200.000')
  await expect(summary).toContainText('$583.000')

  await expect(
    chart.getByRole('heading', { level: 2, name: 'Distribución del valor de los fletes' }),
  ).toBeVisible()
  const svg = chart.locator('svg')
  await expect(svg).toHaveAttribute('role', 'group')
  await expect(svg).toHaveAccessibleName(
    'Gráfico de torta de la distribución del valor de fletes',
  )
  await expect(svg.locator('desc')).toContainText(
    'Distribución del valor de fletes por $1.000.000: Arriendo de rampla: $130.000 (13% del valor de fletes); Comisión: $87.000 (8,7% del valor de fletes); Gastos reales: $200.000 (20% del valor de fletes); Utilidad: $583.000 (58,3% del valor de fletes).',
  )

  const legend = chartLegend(page)
  await expect(legend.getByRole('button')).toHaveCount(4)
  const expectedLabels = [
    'Arriendo de rampla: $130.000 (13% del valor de fletes)',
    'Comisión: $87.000 (8,7% del valor de fletes)',
    'Gastos reales: $200.000 (20% del valor de fletes)',
    'Utilidad: $583.000 (58,3% del valor de fletes)',
  ] as const
  for (const label of expectedLabels) {
    const button = legend.getByRole('button', { name: label, exact: true })
    await expect(button).toBeVisible()
    expect((await boxOf(button)).height).toBeGreaterThanOrEqual(48)
  }
  await expect(legend.getByRole('button', { name: /^Valor de fletes:/ })).toHaveCount(0)

  // Rótulos, montos y porcentajes siempre visibles, sin depender del hover.
  for (const text of [
    'Arriendo de rampla',
    'Comisión',
    'Gastos reales',
    'Utilidad',
    '$130.000',
    '$87.000',
    '$200.000',
    '$583.000',
    '13% del valor de fletes',
    '8,7% del valor de fletes',
    '20% del valor de fletes',
    '58,3% del valor de fletes',
  ]) {
    await expect(legend.getByText(text, { exact: true }).first()).toBeVisible()
  }

  const selectedDetail = chartDetail(page)
  await expect(selectedDetail).toBeVisible()
  await expect(selectedDetail).toContainText('Arriendo de rampla')
  await expect(selectedDetail).toContainText('$130.000')
  await expect(selectedDetail).toContainText('13% del valor de fletes')

  // Pasar el puntero por la porción de Comisión actualiza el detalle.
  await arcButton(page, 'Comisión').hover()
  await expect(selectedDetail).toContainText('Comisión')
  await expect(selectedDetail).toContainText('$87.000')
  await expect(selectedDetail).toContainText('8,7% del valor de fletes')

  // La leyenda nativa de teclado es equivalente y mantiene pressed.
  const realExpensesButton = legendButton(page, 'Gastos reales')
  await realExpensesButton.focus()
  await page.keyboard.press('Enter')
  await expect(realExpensesButton).toHaveAttribute('aria-pressed', 'true')
  await expect(selectedDetail).toContainText('Gastos reales')
  await expect(selectedDetail).toContainText('$200.000')
  await expect(selectedDetail).toContainText('20% del valor de fletes')
})

test('en móvil la torta y la leyenda táctil de 48 px muestran el detalle al tocar sin desborde horizontal', async ({
  page,
  request,
}) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 390, height: 844 })
  await seedDistribution(page, request)
  await page.goto('/utilidad')

  await expect(
    summaryRegion(page).getByRole('heading', { level: 2, name: 'Resumen del mes' }),
  ).toBeVisible()
  const chart = chartRegion(page)
  await expect(chart).toBeVisible()

  for (const label of ['Arriendo de rampla', 'Comisión', 'Gastos reales', 'Utilidad']) {
    const box = await boxOf(legendButton(page, label))
    expect(box.height).toBeGreaterThanOrEqual(48)
    expect(box.width).toBeGreaterThanOrEqual(48)
  }

  const selectedDetail = chartDetail(page)
  await expect(selectedDetail).toBeVisible()

  // Toque sobre la porción de Comisión.
  await arcButton(page, 'Comisión').click()
  await expect(selectedDetail).toContainText('Comisión')
  await expect(selectedDetail).toContainText('$87.000')
  await expect(selectedDetail).toContainText('8,7% del valor de fletes')

  // Toque sobre el botón nativo Utilidad de la leyenda.
  await legendButton(page, 'Utilidad').click()
  await expect(selectedDetail).toContainText('Utilidad')
  await expect(selectedDetail).toContainText('$583.000')
  await expect(selectedDetail).toContainText('58,3% del valor de fletes')

  const overflow = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
  }))
  expect(overflow.documentWidth).toBeLessThanOrEqual(overflow.viewportWidth)
  const chartBox = await boxOf(chart)
  expect(chartBox.x).toBeGreaterThanOrEqual(0)
  expect(chartBox.x + chartBox.width).toBeLessThanOrEqual(390)
})

test('cambiar el mes actualiza la distribución y un mes sin valor de fletes muestra el estado vacío explícito sin torta', async ({
  page,
  request,
}) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'flete-diciembre',
      date: '2026-12-01',
      deliveryDate: '2026-12-10',
      origin: 'Maipú',
      destination: 'Rancagua',
      freightValue: 1000000,
      fuelLoads: [
        {
          id: 'carga-diciembre',
          odometer: 1000,
          liters: 100,
          amount: 200000,
          paymentMethod: 'cash',
        },
      ],
    }),
    seedTrip({
      id: 'flete-noviembre',
      date: '2026-11-01',
      deliveryDate: '2026-11-20',
      origin: 'Santiago',
      destination: 'Talca',
      freightValue: 2000000,
      fuelLoads: [
        {
          id: 'carga-noviembre',
          odometer: 2000,
          liters: 50,
          amount: 100000,
          paymentMethod: 'shell',
        },
      ],
    }),
  ])
  await page.goto('/utilidad')

  const chart = chartRegion(page)
  await expect(chartLegend(page).getByRole('button')).toHaveCount(4)
  await expect(legendButton(page, 'Utilidad')).toHaveAccessibleName(
    'Utilidad: $583.000 (58,3% del valor de fletes)',
  )

  await page.getByLabel('Mes', { exact: true }).fill('2026-11')
  await expect(legendButton(page, 'Arriendo de rampla')).toHaveAccessibleName(
    'Arriendo de rampla: $260.000 (13% del valor de fletes)',
  )
  await expect(legendButton(page, 'Comisión')).toHaveAccessibleName(
    'Comisión: $174.000 (8,7% del valor de fletes)',
  )
  await expect(legendButton(page, 'Gastos reales')).toHaveAccessibleName(
    'Gastos reales: $100.000 (5% del valor de fletes)',
  )
  await expect(legendButton(page, 'Utilidad')).toHaveAccessibleName(
    'Utilidad: $1.466.000 (73,3% del valor de fletes)',
  )
  await expect(chart).not.toContainText('$583.000')
  await expect(chartDetail(page)).toContainText('$260.000')
  await expect(chartDetail(page)).toContainText('13% del valor de fletes')

  await page.getByLabel('Mes', { exact: true }).fill('2027-01')
  await expect(
    chart.getByText('No hay valor de fletes en este mes para distribuir.', { exact: true }),
  ).toBeVisible()
  await expect(chart.locator('svg')).toHaveCount(0)
  await expect(chartLegend(page)).toHaveCount(0)
  await expect(chart.getByRole('button')).toHaveCount(0)
  await expect(detailRegion(page).getByRole('status')).toHaveText(
    'No hay fletes entregados en este mes',
  )
})

test('una utilidad negativa muestra una explicación de pérdida sin torta y conserva el resumen firmado y los costos', async ({
  page,
  request,
}) => {
  test.setTimeout(120000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'flete-perdida',
      date: '2026-12-01',
      deliveryDate: '2026-12-10',
      origin: 'Maipú',
      destination: 'Rancagua',
      freightValue: 1000000,
      fuelLoads: [
        {
          id: 'carga-perdida',
          odometer: 1000,
          liters: 200,
          amount: 900000,
          paymentMethod: 'cash',
        },
      ],
    }),
  ])
  await page.goto('/utilidad')

  const summary = summaryRegion(page)
  const utilityRow = summary.locator('dl > div').filter({ hasText: 'Utilidad' })
  await expect(utilityRow.locator('dd')).toHaveText('-$117.000')
  await expect(utilityRow.locator('dd')).toHaveClass(/text-red-600/)
  for (const amount of ['$1.000.000', '$130.000', '$87.000', '$900.000']) {
    await expect(summary).toContainText(amount)
  }

  const chart = chartRegion(page)
  await expect(
    chart.getByText('Utilidad negativa: no se puede mostrar la torta', { exact: true }),
  ).toBeVisible()
  await expect(
    chart.getByText(
      'La utilidad del mes es negativa porque los costos superan el valor de los fletes.',
      { exact: true },
    ),
  ).toBeVisible()
  await expect(
    chart.getByText(
      'Una pérdida no se puede representar como una porción del valor de los fletes.',
      { exact: true },
    ),
  ).toBeVisible()
  await expect(chart).toContainText('-$117.000')
  for (const amount of ['$130.000', '$87.000', '$900.000']) {
    await expect(chart).toContainText(amount)
  }
  await expect(chart.locator('svg')).toHaveCount(0)
  await expect(chart.getByRole('list')).toHaveCount(0)
  await expect(chart.getByRole('button')).toHaveCount(0)
})
