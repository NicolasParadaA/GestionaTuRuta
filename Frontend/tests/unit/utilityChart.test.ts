import { deepStrictEqual, ok, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  utilityLabels,
  utilityReportOf,
  type UtilityMonthSummary,
} from '../../src/features/fletes/domain/utility'
import {
  utilityChartLabels,
  utilityChartOf,
} from '../../src/features/fletes/domain/utilityChart'
import { sampleFuelLoad, sampleTrip } from './fixtures'

const december = '2026-12'

const partitionSummary: UtilityMonthSummary = {
  freightTotal: 1000000,
  ramplaRentTotal: 130000,
  commissionTotal: 87000,
  realExpensesTotal: 200000,
  utilityTotal: 583000,
}

const zeroSummary: UtilityMonthSummary = {
  freightTotal: 0,
  ramplaRentTotal: 0,
  commissionTotal: 0,
  realExpensesTotal: 0,
  utilityTotal: 0,
}

test('utilityChartOf reparte 1.000.000 en 130.000 + 87.000 + 200.000 + 583.000 sin sumar el bruto como porción', () => {
  const trip = sampleTrip({
    id: 'flete-distribucion',
    deliveryDate: '2026-12-10',
    freightValue: 1000000,
    fuelLoads: [sampleFuelLoad({ id: 'carga', amount: 200000, paymentMethod: 'cash' })],
  })
  const report = utilityReportOf([trip], [], december)
  const chart = utilityChartOf(report.summary)

  deepStrictEqual(report.summary, partitionSummary)
  strictEqual(chart.status, 'ready')
  if (chart.status !== 'ready') return

  deepStrictEqual(
    chart.slices.map((slice) => ({
      id: slice.id,
      label: slice.label,
      amount: slice.amount,
    })),
    [
      { id: 'ramplaRent', label: 'Arriendo de rampla', amount: 130000 },
      { id: 'commission', label: 'Comisión', amount: 87000 },
      { id: 'realExpenses', label: 'Gastos reales', amount: 200000 },
      { id: 'utility', label: 'Utilidad', amount: 583000 },
    ],
  )
  strictEqual(chart.total, 1000000)
  strictEqual(
    chart.slices.reduce((sum, slice) => sum + slice.amount, 0),
    report.summary.freightTotal,
  )
  strictEqual(
    chart.slices.some((slice) => slice.label === utilityLabels.freightTotal),
    false,
  )
  strictEqual(chart.fullCircle, false)
  strictEqual(chart.slices[0]?.startAngle, 0)
  strictEqual(chart.slices.at(-1)?.endAngle, 360)
})

test('utilityChartOf calcula porcentajes del valor de fletes y ángulos finitos y crecientes', () => {
  const chart = utilityChartOf(partitionSummary)

  strictEqual(chart.status, 'ready')
  if (chart.status !== 'ready') return

  deepStrictEqual(
    chart.slices.map((slice) => slice.percent),
    [13, 8.7, 20, 58.3],
  )
  deepStrictEqual(
    chart.slices.map((slice) => slice.fraction),
    [0.13, 0.087, 0.2, 0.583],
  )
  strictEqual(
    Math.round(chart.slices.reduce((sum, slice) => sum + slice.percent, 0) * 10) / 10,
    100,
  )

  for (const slice of chart.slices) {
    ok(Number.isFinite(slice.amount))
    ok(Number.isFinite(slice.percent))
    ok(Number.isFinite(slice.fraction))
    ok(Number.isFinite(slice.startAngle))
    ok(Number.isFinite(slice.endAngle))
    ok(slice.endAngle > slice.startAngle)
  }
  strictEqual(JSON.stringify(chart).includes('NaN'), false)
})

test('utilityChartOf devuelve un estado vacío explícito cuando no hay valor de fletes en el mes', () => {
  deepStrictEqual(utilityChartOf(zeroSummary), { status: 'empty', slices: [] })
})

test('utilityChartOf omite las porciones en cero y conserva el reparto del resto', () => {
  const withoutExpenses = utilityChartOf({
    freightTotal: 1000000,
    ramplaRentTotal: 130000,
    commissionTotal: 87000,
    realExpensesTotal: 0,
    utilityTotal: 783000,
  })

  strictEqual(withoutExpenses.status, 'ready')
  if (withoutExpenses.status !== 'ready') return
  deepStrictEqual(
    withoutExpenses.slices.map((slice) => [slice.id, slice.amount]),
    [
      ['ramplaRent', 130000],
      ['commission', 87000],
      ['utility', 783000],
    ],
  )
  deepStrictEqual(
    withoutExpenses.slices.map((slice) => slice.percent),
    [13, 8.7, 78.3],
  )
  strictEqual(
    withoutExpenses.slices.reduce((sum, slice) => sum + slice.amount, 0),
    1000000,
  )

  const withoutUtility = utilityChartOf({
    freightTotal: 1000000,
    ramplaRentTotal: 130000,
    commissionTotal: 87000,
    realExpensesTotal: 783000,
    utilityTotal: 0,
  })

  strictEqual(withoutUtility.status, 'ready')
  if (withoutUtility.status !== 'ready') return
  deepStrictEqual(
    withoutUtility.slices.map((slice) => slice.id),
    ['ramplaRent', 'commission', 'realExpenses'],
  )
  strictEqual(withoutUtility.slices.some((slice) => slice.amount === 0), false)
})

test('utilityChartOf no dibuja torta con utilidad negativa: conserva el signo y los costos legibles', () => {
  const chart = utilityChartOf({
    freightTotal: 1000000,
    ramplaRentTotal: 130000,
    commissionTotal: 87000,
    realExpensesTotal: 900000,
    utilityTotal: -117000,
  })

  deepStrictEqual(chart, {
    status: 'loss',
    total: 1000000,
    utilityTotal: -117000,
    costs: {
      ramplaRentTotal: 130000,
      commissionTotal: 87000,
      realExpensesTotal: 900000,
    },
    slices: [],
  })
  strictEqual(JSON.stringify(chart).includes('NaN'), false)
})

test('utilityChartOf produce un círculo completo para una sola porción y ningún NaN', () => {
  const chart = utilityChartOf({
    freightTotal: 1000000,
    ramplaRentTotal: 0,
    commissionTotal: 0,
    realExpensesTotal: 0,
    utilityTotal: 1000000,
  })

  strictEqual(chart.status, 'ready')
  if (chart.status !== 'ready') return

  strictEqual(chart.fullCircle, true)
  strictEqual(chart.slices.length, 1)
  deepStrictEqual(chart.slices[0], {
    id: 'utility',
    label: 'Utilidad',
    amount: 1000000,
    percent: 100,
    fraction: 1,
    startAngle: 0,
    endAngle: 360,
  })
  for (const value of [chart.total, chart.slices[0]?.amount, chart.slices[0]?.percent]) {
    ok(typeof value === 'number' && Number.isFinite(value))
  }
  strictEqual(JSON.stringify(chart).includes('NaN'), false)
})

test('utilityChartOf guarda entradas negativas o no finitas como estado inválido', () => {
  const invalidSummaries: readonly UtilityMonthSummary[] = [
    { ...partitionSummary, freightTotal: -1 },
    { ...partitionSummary, ramplaRentTotal: -1 },
    { ...partitionSummary, commissionTotal: Number.NaN },
    { ...partitionSummary, realExpensesTotal: Number.POSITIVE_INFINITY },
    { ...partitionSummary, freightTotal: Number.NaN },
    { ...partitionSummary, utilityTotal: Number.NEGATIVE_INFINITY },
    { ...partitionSummary, utilityTotal: 999999 },
  ]

  for (const summary of invalidSummaries) {
    deepStrictEqual(utilityChartOf(summary), { status: 'invalid', slices: [] })
  }
})

test('utilityChartLabels define los textos de la distribución del valor de fletes', () => {
  deepStrictEqual(utilityChartLabels, {
    title: 'Distribución del valor de los fletes',
    subtitle:
      'Arriendo de rampla, comisión, gastos reales y utilidad sobre el valor de fletes del mes.',
    empty: 'No hay valor de fletes en este mes para distribuir.',
    lossTitle: 'Utilidad negativa: no se puede mostrar la torta',
    lossExplanation:
      'La utilidad del mes es negativa porque los costos superan el valor de los fletes.',
    lossNote: 'Una pérdida no se puede representar como una porción del valor de los fletes.',
    invalid:
      'No se puede mostrar la distribución porque los totales del mes contienen valores no válidos.',
    detail: 'Detalle de la porción',
    legend: 'Porciones de la distribución',
    percentSuffix: 'del valor de fletes',
    svgLabel: 'Gráfico de torta de la distribución del valor de fletes',
  })
})
