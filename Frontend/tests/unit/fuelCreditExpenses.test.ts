import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import {
  creditFuelDateTextOf,
  creditFuelGuideTextOf,
  duplicateFuelGuideLoadIdsOf,
  fuelLoadsForCalculationsOf,
  fuelPaymentMethodLabels,
  hasDuplicateFuelGuides,
  isContentfulFuelLoad,
  isCreditFuelLoad,
  isCreditFuelPaymentMethod,
  isValidFuelDate,
  isValidFuelGuide,
  missingFuelCreditFieldLabel,
  missingFuelCreditFieldsOf,
} from '../../src/features/fletes/domain/fuelLoad'
import {
  creditsOf,
  creditSummaryOf,
  creditsPageOf,
  defaultCreditFilters,
  filterCredits,
  creditStatusFilterLabels,
  creditStatusFilters,
  creditSummaryLabels,
  CREDITS_PAGE_SIZE,
} from '../../src/features/fletes/domain/credits'
import {
  defaultExpenseFilters,
  expenseMethodFilterLabels,
  expenseMethodFilters,
  expenseSummaryOf,
  filterMovementsWithFilters,
  matchesExpenseFilters,
} from '../../src/features/fletes/domain/expenseFilters'
import { movementsOf } from '../../src/features/fletes/domain/movements'
import { monthlyBalanceInRangeOf, monthlyBalanceOf } from '../../src/features/fletes/domain/monthlyBalance'
import { monthlySummaryOf } from '../../src/features/fletes/domain/monthlySummary'
import { monthlyExpenseChartOf } from '../../src/features/fletes/domain/expenseChart'
import {
  monthlyProfitChartOf,
  realExpensesOf,
  tripRealExpensesOf,
  tripUtilityOf,
} from '../../src/features/fletes/domain/freightProfit'
import { balanceOf } from '../../src/features/fletes/domain/tripBalance'
import {
  fuelLitersOf,
  fuelLoadCountOf,
  fuelTotalOf,
} from '../../src/features/fletes/domain/tripMetrics'
import { fuelEfficiencyOf, fuelSummaryOf } from '../../src/features/fletes/domain/fuelEfficiency'
import { aggregateFuelLitersOf } from '../../src/features/fletes/domain/fuelLitersAggregate'
import { utilityReportOf } from '../../src/features/fletes/domain/utility'
import { utilityChartOf } from '../../src/features/fletes/domain/utilityChart'
import {
  expenseCategories,
  isExpenseCategory,
  isValidOtherExpenseDescription,
  normalizeExpenseCategory,
  otherExpenseDescriptionErrorOf,
  otherExpenseDescriptionFallback,
  otherExpenseDescriptionOf,
  otherExpenseDescriptionRequiredMessage,
  invalidOtherExpenseDescriptionIdsOf,
  normalizeOtherExpenseDescription,
  expenseConceptForSaveOf,
} from '../../src/features/fletes/domain/expense'
import {
  expenseCategoryFilterLabels,
  expenseCategoryFilters,
  expenseCategoryLabels,
} from '../../src/features/fletes/domain/expenseCategories'
import { firstInvalidTripFieldOf } from '../../src/features/fletes/domain/tripFormSteps'
import { sampleAdvance, sampleExpense, sampleFuelLoad, sampleTrip } from './fixtures'

const referenceDate = new Date(2026, 11, 20, 12, 0, 0)

const creditLoad = (overrides: Parameters<typeof sampleFuelLoad>[0] = {}) =>
  sampleFuelLoad({
    odometer: 100,
    liters: 10,
    amount: 20000,
    paymentMethod: 'shell',
    fuelDate: '2026-12-10',
    fuelGuide: 'G-100',
    creditPaid: false,
    creditPaidAt: null,
    ...overrides,
  })

test('métodos de pago: etiquetas nuevas y helper de crédito', () => {
  deepStrictEqual(fuelPaymentMethodLabels, {
    cash: 'Efectivo',
    shell: 'Shell (crédito)',
    copec: 'Copec (crédito)',
  })
  strictEqual(isCreditFuelPaymentMethod('shell'), true)
  strictEqual(isCreditFuelPaymentMethod('copec'), true)
  strictEqual(isCreditFuelPaymentMethod('cash'), false)
  strictEqual(isCreditFuelPaymentMethod(null), false)
  strictEqual(isCreditFuelPaymentMethod('otro'), false)
  strictEqual(isCreditFuelLoad(creditLoad()), true)
  strictEqual(isCreditFuelLoad(sampleFuelLoad({ paymentMethod: 'cash' })), false)
})

test('fuelLoad contentful y validaciones de fecha/guía/crédito', () => {
  strictEqual(isContentfulFuelLoad(sampleFuelLoad()), false)
  strictEqual(isContentfulFuelLoad(sampleFuelLoad({ fuelDate: '2026-12-10' })), true)
  strictEqual(isContentfulFuelLoad(sampleFuelLoad({ fuelGuide: 'G-1' })), true)
  strictEqual(isContentfulFuelLoad(sampleFuelLoad({ creditPaid: true })), true)

  strictEqual(isValidFuelDate('2024-02-29', referenceDate), true)
  strictEqual(isValidFuelDate('2026-12-20', referenceDate), true)
  strictEqual(isValidFuelDate('2026-12-21', referenceDate), false)
  strictEqual(isValidFuelDate('2026-02-30', referenceDate), false)
  strictEqual(isValidFuelDate('20-12-2026', referenceDate), false)
  strictEqual(isValidFuelDate('', referenceDate), false)

  strictEqual(isValidFuelGuide('G-100'), true)
  strictEqual(isValidFuelGuide('  G-100  '), true)
  strictEqual(isValidFuelGuide(''), false)
  strictEqual(isValidFuelGuide('   '), false)
  strictEqual(isValidFuelGuide('x'.repeat(40)), true)
  strictEqual(isValidFuelGuide('x'.repeat(41)), false)

  const loads = [
    sampleFuelLoad({ id: 'a', fuelGuide: 'g-100' }),
    sampleFuelLoad({ id: 'b', fuelGuide: 'G-100 ' }),
    sampleFuelLoad({ id: 'c', fuelGuide: 'G-200' }),
    sampleFuelLoad({ id: 'd', fuelGuide: '' }),
    sampleFuelLoad({ id: 'e', fuelGuide: '  ' }),
  ]
  deepStrictEqual(duplicateFuelGuideLoadIdsOf(loads), ['a', 'b'])
  strictEqual(hasDuplicateFuelGuides(loads), true)
  strictEqual(hasDuplicateFuelGuides(loads.slice(2)), false)

  strictEqual(missingFuelCreditFieldLabel, 'Falta completar')
  strictEqual(creditFuelDateTextOf(''), 'Falta completar')
  strictEqual(creditFuelDateTextOf('2026-12-10'), '2026-12-10')
  strictEqual(creditFuelGuideTextOf('  '), 'Falta completar')
  strictEqual(creditFuelGuideTextOf(' G-1 '), 'G-1')
  deepStrictEqual(missingFuelCreditFieldsOf(creditLoad({ fuelDate: '', fuelGuide: '' })), [
    'fuelDate',
    'fuelGuide',
  ])
  deepStrictEqual(missingFuelCreditFieldsOf(creditLoad()), [])

  const cash = sampleFuelLoad({ paymentMethod: 'cash', amount: 1000 })
  const shell = creditLoad({ id: 'shell', amount: 2000 })
  const copec = creditLoad({ id: 'copec', amount: 3000, paymentMethod: 'copec' })
  deepStrictEqual(
    fuelLoadsForCalculationsOf([cash, shell, copec]).map((load) => load.id),
    [cash.id],
  )
  deepStrictEqual(
    fuelLoadsForCalculationsOf([cash, shell, copec], { includeCreditFuel: true }).map((load) => load.id),
    [cash.id, 'shell', 'copec'],
  )
})

test('credits.ts deriva créditos activos, totales, filtros, orden y paginación', () => {
  const trips = [
    sampleTrip({
      id: 'flete-a',
      guide: 'FLETE-A',
      origin: 'Santiago',
      destination: 'Rancagua',
      fuelLoads: [
        creditLoad({
          id: 'c1',
          fuelDate: '2026-12-10',
          fuelGuide: 'G-100',
          amount: 20000,
          paymentMethod: 'shell',
          creditPaid: false,
        }),
        creditLoad({
          id: 'c2',
          fuelDate: '2026-12-12',
          fuelGuide: 'G-200',
          amount: 30000,
          paymentMethod: 'copec',
          creditPaid: true,
          creditPaidAt: '2026-12-12T10:00:00.000Z',
        }),
        sampleFuelLoad({
          id: 'cash',
          amount: 99999,
          paymentMethod: 'cash',
          fuelDate: '2026-12-11',
          fuelGuide: 'C-1',
          creditPaid: true,
          creditPaidAt: '2026-12-11T10:00:00.000Z',
        }),
      ],
    }),
    sampleTrip({
      id: 'flete-b',
      guide: 'FLETE-B',
      origin: 'Talca',
      destination: 'Temuco',
      fuelLoads: [
        creditLoad({
          id: 'c3',
          fuelDate: '',
          fuelGuide: '',
          amount: null,
          paymentMethod: 'shell',
          creditPaid: false,
        }),
      ],
    }),
  ]

  const entries = creditsOf(trips)
  deepStrictEqual(
    entries.map((entry) => entry.loadId),
    ['c2', 'c1', 'c3'],
  )
  deepStrictEqual(
    entries.map((entry) => ({
      tripId: entry.tripId,
      route: entry.route,
      fuelDate: entry.fuelDate,
      fuelGuide: entry.fuelGuide,
      methodLabel: entry.methodLabel,
      amount: entry.amount,
      paid: entry.paid,
      paidAt: entry.paidAt,
    })),
    [
      {
        tripId: 'flete-a',
        route: 'Santiago → Rancagua',
        fuelDate: '2026-12-12',
        fuelGuide: 'G-200',
        methodLabel: 'Copec (crédito)',
        amount: 30000,
        paid: true,
        paidAt: '2026-12-12T10:00:00.000Z',
      },
      {
        tripId: 'flete-a',
        route: 'Santiago → Rancagua',
        fuelDate: '2026-12-10',
        fuelGuide: 'G-100',
        methodLabel: 'Shell (crédito)',
        amount: 20000,
        paid: false,
        paidAt: null,
      },
      {
        tripId: 'flete-b',
        route: 'Talca → Temuco',
        fuelDate: '',
        fuelGuide: '',
        methodLabel: 'Shell (crédito)',
        amount: null,
        paid: false,
        paidAt: null,
      },
    ],
  )

  deepStrictEqual(creditSummaryOf(entries), {
    total: 50000,
    pending: 20000,
    paid: 30000,
    missingAmountCount: 1,
  })
  deepStrictEqual(creditStatusFilters, ['all', 'pending', 'paid'])
  deepStrictEqual(creditStatusFilterLabels, {
    all: 'Todos',
    pending: 'Pendiente',
    paid: 'Pagado',
  })
  deepStrictEqual(creditSummaryLabels, {
    total: 'Total general',
    pending: 'Pendiente',
    paid: 'Pagado',
  })

  deepStrictEqual(
    filterCredits(entries, { status: 'pending', query: '' }).map((entry) => entry.loadId),
    ['c1', 'c3'],
  )
  deepStrictEqual(
    filterCredits(entries, { status: 'paid', query: '  g-200 ' }).map((entry) => entry.loadId),
    ['c2'],
  )
  deepStrictEqual(
    filterCredits(entries, { status: 'all', query: 'temuco' }).map((entry) => entry.loadId),
    ['c3'],
  )
  deepStrictEqual(
    filterCredits(entries, { status: 'all', query: 'flete-a' }).map((entry) => entry.loadId),
    ['c2', 'c1'],
  )
  deepStrictEqual(
    filterCredits(entries, { status: 'all', query: 'flete-b' }).map((entry) => entry.loadId),
    ['c3'],
  )
  deepStrictEqual(defaultCreditFilters(), { status: 'all', query: '' })

  strictEqual(CREDITS_PAGE_SIZE, 4)
  const page = creditsPageOf(entries, 0)
  deepStrictEqual(
    page.items.map((entry) => entry.loadId),
    ['c2', 'c1', 'c3'],
  )
  strictEqual(page.pageSize, 4)
  strictEqual(page.pageCount, 1)
  const clamped = creditsPageOf(entries, 99)
  strictEqual(clamped.page, 0)

  const many = sampleTrip({
    id: 'flete-muchos',
    fuelLoads: Array.from({ length: 5 }, (_, index) =>
      creditLoad({
        id: `carga-${index + 1}`,
        fuelDate: `2026-12-0${index + 1}`,
        fuelGuide: `G-${index + 1}`,
        amount: 1000 * (index + 1),
      }),
    ),
  })
  const manyEntries = creditsOf([many])
  const firstPage = creditsPageOf(manyEntries, 0)
  const secondPage = creditsPageOf(manyEntries, 1)
  strictEqual(firstPage.pageCount, 2)
  deepStrictEqual(
    firstPage.items.map((entry) => entry.loadId),
    ['carga-5', 'carga-4', 'carga-3', 'carga-2'],
  )
  deepStrictEqual(
    secondPage.items.map((entry) => entry.loadId),
    ['carga-1'],
  )
})

test('todos los cálculos salvo Utilidad excluyen cargas de crédito', () => {
  const creditShell = creditLoad({
    id: 'shell',
    odometer: 120100,
    liters: 100,
    amount: 20000,
    paymentMethod: 'shell',
    fuelDate: '2026-12-10',
    fuelGuide: 'G-100',
    creditPaid: false,
  })
  const creditCopec = creditLoad({
    id: 'copec',
    odometer: 120500,
    liters: 50,
    amount: 30000,
    paymentMethod: 'copec',
    fuelDate: '2026-12-11',
    fuelGuide: 'G-200',
    creditPaid: true,
    creditPaidAt: '2026-12-11T09:00:00.000Z',
  })
  const cash = sampleFuelLoad({
    id: 'cash',
    odometer: 120000,
    liters: 20,
    amount: 10000,
    paymentMethod: 'cash',
    fuelDate: '2026-12-09',
    fuelGuide: 'C-1',
  })
  const trip = sampleTrip({
    id: 'flete-1',
    date: '2026-12-01',
    deliveryDate: '2026-12-10',
    freightValue: 1000000,
    startOdometer: 120000,
    endOdometer: 120600,
    fuelLoads: [creditShell, creditCopec],
    advances: [sampleAdvance({ id: 'abono', date: '2026-12-05', amount: 100000 })],
  })
  const cashTrip = sampleTrip({
    id: 'flete-2',
    date: '2026-12-01',
    deliveryDate: '2026-12-10',
    freightValue: 500000,
    startOdometer: 120000,
    endOdometer: 120600,
    fuelLoads: [cash],
  })
  const expenses = [
    sampleExpense({
      id: 'peaje',
      tripId: 'flete-1',
      date: '2026-12-10',
      concept: 'Peaje',
      amount: 5000,
      category: 'toll',
    }),
  ]
  const december = new Date(2026, 11, 15, 12, 0, 0)

  deepStrictEqual(
    movementsOf([trip], []).map((movement) => movement.id),
    [],
  )
  deepStrictEqual(
    movementsOf([trip, cashTrip], []).map((movement) => movement.id),
    ['fuel:flete-2:cash'],
  )

  const filters = defaultExpenseFilters(december)
  deepStrictEqual(expenseSummaryOf([trip, cashTrip], expenses, filters), {
    totalSpent: 15000,
    advancesReceived: 100000,
    fuelLiters: 20,
    fuelAmount: 10000,
    tollAndOtherAmount: 5000,
  })

  deepStrictEqual(monthlyBalanceOf([trip, cashTrip], expenses, december), {
    openingBalance: 0,
    advances: 100000,
    expenses: 15000,
    closingBalance: 85000,
  })
  deepStrictEqual(monthlyBalanceInRangeOf([trip, cashTrip], expenses, '2026-12-01', '2026-12-31'), {
    openingBalance: 0,
    advances: 100000,
    expenses: 15000,
    closingBalance: 85000,
  })
  deepStrictEqual(monthlySummaryOf([trip, cashTrip], expenses, december), {
    totalSpent: 15000,
    advancesReceived: 100000,
    fuelLiters: 20,
    fuelAmount: 10000,
    tollAndOtherAmount: 5000,
  })

  const chart = monthlyExpenseChartOf([trip, cashTrip], expenses, december)
  deepStrictEqual(
    chart.buckets.map((bucket) => bucket.id),
    ['fuel:cash', 'toll'],
  )
  strictEqual(chart.total, 15000)

  deepStrictEqual(
    monthlyProfitChartOf([trip, cashTrip], expenses, december).bars.map((bar) => bar.tripId),
    ['flete-1', 'flete-2'],
  )
  const profit = monthlyProfitChartOf([trip], expenses, december)
  strictEqual(profit.bars[0]?.utility, 778000)

  strictEqual(balanceOf(trip, expenses), 95000)
  strictEqual(fuelTotalOf(trip.fuelLoads), 0)
  strictEqual(fuelTotalOf([cash, creditShell]), 10000)
  strictEqual(fuelLitersOf(trip.fuelLoads), 0)
  strictEqual(fuelLitersOf([cash, creditShell]), 20)
  strictEqual(fuelLoadCountOf(trip.fuelLoads), 0)
  strictEqual(fuelLoadCountOf([cash, creditShell]), 1)

  strictEqual(fuelEfficiencyOf(trip), null)
  deepStrictEqual(fuelSummaryOf(trip), { status: 'without-loads' })
  strictEqual(fuelEfficiencyOf(cashTrip), 600 / 20)

  strictEqual(realExpensesOf('flete-1', trip.fuelLoads, expenses), 5000)
  strictEqual(tripRealExpensesOf(trip, expenses), 5000)
  strictEqual(tripUtilityOf(trip, expenses), 778000)
  strictEqual(
    realExpensesOf('flete-1', trip.fuelLoads, expenses, { includeCreditFuel: true }),
    55000,
  )

  strictEqual(aggregateFuelLitersOf([trip, cashTrip], { referenceDate: december }), 20)
  strictEqual(
    aggregateFuelLitersOf([trip], {
      referenceDate: december,
      includeCreditFuel: true,
    }),
    150,
  )
})

test('Utilidad es la única pantalla que suma créditos (incluidos pendientes y pagados)', () => {
  const trip = sampleTrip({
    id: 'flete-utilidad',
    deliveryDate: '2026-12-10',
    freightValue: 1000000,
    fuelLoads: [
      sampleFuelLoad({
        id: 'shell',
        amount: 40000,
        paymentMethod: 'shell',
        fuelDate: '2026-12-09',
        fuelGuide: 'G-1',
        creditPaid: false,
      }),
      sampleFuelLoad({
        id: 'copec',
        amount: 60000,
        paymentMethod: 'copec',
        fuelDate: '2026-12-10',
        fuelGuide: 'G-2',
        creditPaid: true,
        creditPaidAt: '2026-12-10T10:00:00.000Z',
      }),
      sampleFuelLoad({
        id: 'cash',
        amount: 10000,
        paymentMethod: 'cash',
        fuelDate: '2026-12-08',
        fuelGuide: 'G-3',
      }),
    ],
  })
  const report = utilityReportOf([trip], [], '2026-12')
  deepStrictEqual(report.summary, {
    freightTotal: 1000000,
    ramplaRentTotal: 130000,
    commissionTotal: 87000,
    realExpensesTotal: 110000,
    utilityTotal: 673000,
  })
  strictEqual(report.trips[0]?.realExpenses, 110000)
  const chart = utilityChartOf(report.summary)
  strictEqual(chart.status, 'ready')
  if (chart.status === 'ready') {
    strictEqual(
      chart.slices.find((slice) => slice.id === 'realExpenses')?.amount,
      110000,
    )
  }
})

test('Pasajes entre Alimentación y Otros en catálogo, filtros, movimientos y gráfica', () => {
  deepStrictEqual(expenseCategories, ['toll', 'parts', 'food', 'fares', 'other'])
  deepStrictEqual(expenseCategoryFilters, [
    'all',
    'toll',
    'parts',
    'food',
    'fares',
    'other',
  ])
  deepStrictEqual(expenseCategoryLabels, {
    toll: 'Peajes',
    parts: 'Repuestos',
    food: 'Alimentación',
    fares: 'Pasajes',
    other: 'Otros',
  })
  strictEqual(expenseCategoryFilterLabels.fares, 'Pasajes')
  strictEqual(isExpenseCategory('fares'), true)
  strictEqual(normalizeExpenseCategory('fares'), 'fares')
  strictEqual(normalizeExpenseCategory('transporte'), 'other')

  const trip = sampleTrip({ id: 'flete-1', deliveryDate: '2026-12-10' })
  const expenses = [
    sampleExpense({
      id: 'pasaje',
      tripId: trip.id,
      date: '2026-12-10',
      amount: 2500,
      category: 'fares',
    }),
  ]
  const movements = movementsOf([trip], expenses)
  strictEqual(movements[0]?.title, 'Pasajes')
  strictEqual(movements[0]?.category, 'fares')
  const december = new Date(2026, 11, 15, 12, 0, 0)
  deepStrictEqual(
    monthlyExpenseChartOf([trip], expenses, december).buckets.map((bucket) => bucket.id),
    ['fares'],
  )
  deepStrictEqual(monthlyBalanceOf([trip], expenses, december), {
    openingBalance: 0,
    advances: 0,
    expenses: 2500,
    closingBalance: -2500,
  })
})

test('Otros exige descripción 1-120, históricos se muestran como Sin descripción y búsqueda encuentra concept', () => {
  strictEqual(otherExpenseDescriptionFallback, 'Sin descripción')
  strictEqual(
    otherExpenseDescriptionRequiredMessage,
    'Completa la descripción del gasto Otros',
  )
  strictEqual(isValidOtherExpenseDescription(''), false)
  strictEqual(isValidOtherExpenseDescription('   '), false)
  strictEqual(isValidOtherExpenseDescription('  Peaje  '), true)
  strictEqual(isValidOtherExpenseDescription('x'.repeat(120)), true)
  strictEqual(isValidOtherExpenseDescription('x'.repeat(121)), false)
  strictEqual(normalizeOtherExpenseDescription('  Lavado  '), 'Lavado')

  const withConcept = sampleExpense({ id: 'e1', category: 'other', concept: '  Lavado completo ' })
  const emptyConcept = sampleExpense({ id: 'e2', category: 'other', concept: '' })
  const nonOther = sampleExpense({ id: 'e3', category: 'toll', concept: 'Peaje viejo' })

  strictEqual(otherExpenseDescriptionOf(withConcept), 'Lavado completo')
  strictEqual(otherExpenseDescriptionOf(emptyConcept), 'Sin descripción')
  strictEqual(otherExpenseDescriptionErrorOf(withConcept), null)
  strictEqual(otherExpenseDescriptionErrorOf(emptyConcept), otherExpenseDescriptionRequiredMessage)
  strictEqual(otherExpenseDescriptionErrorOf(nonOther), null)
  deepStrictEqual(
    invalidOtherExpenseDescriptionIdsOf([withConcept, emptyConcept, nonOther]),
    ['e2'],
  )
  strictEqual(expenseConceptForSaveOf(withConcept), 'Lavado completo')
  strictEqual(expenseConceptForSaveOf(nonOther), 'Peaje viejo')

  const trip = sampleTrip({ id: 'flete-1', deliveryDate: '2026-12-10' })
  const movements = movementsOf([trip], [withConcept, emptyConcept, nonOther])
  deepStrictEqual(
    movements.map((movement) => [movement.id, movement.title]),
    [
      ['expense:e1', 'Lavado completo'],
      ['expense:e2', 'Sin descripción'],
      ['expense:e3', 'Peajes'],
    ],
  )
  const filters = { ...defaultExpenseFilters(new Date(2026, 11, 15, 12, 0, 0)), query: 'lavado' }
  deepStrictEqual(
    filterMovementsWithFilters(movements, filters).map((movement) => movement.id),
    ['expense:e1'],
  )
  deepStrictEqual(
    filterMovementsWithFilters(movements, {
      ...filters,
      query: 'sin descripcion',
    }).map((movement) => movement.id),
    ['expense:e2'],
  )
  strictEqual(
    matchesExpenseFilters(
      movements.find((movement) => movement.id === 'expense:e1')!,
      filters,
    ),
    true,
  )

  deepStrictEqual(
    firstInvalidTripFieldOf({
      freightInvalid: false,
      weightInvalid: false,
      fuelLitersInvalidIds: [],
      otherDescriptionExpenseIds: ['e2'],
    }),
    { step: 'expenses', elementId: 'e2-concept' },
  )
})

test('filtros de método en Mis gastos solo ofrecen Efectivo y Falta especificar', () => {
  deepStrictEqual(expenseMethodFilters, ['all', 'cash', 'missing'])
  deepStrictEqual(expenseMethodFilterLabels, {
    all: 'Todos los métodos',
    cash: 'Efectivo',
    missing: 'Falta especificar',
  })
})
