import { deepStrictEqual, strictEqual } from 'node:assert'
import { test } from 'node:test'
import { normalizeExpenseCategory } from '../../src/features/fletes/domain/expense'
import {
  utilityLabels,
  utilityReportOf,
  type UtilityMonthSummary,
} from '../../src/features/fletes/domain/utility'
import { sampleAdvance, sampleExpense, sampleFuelLoad, sampleTrip } from './fixtures'

const december = '2026-12'
const november = '2026-11'

const zeroSummary: UtilityMonthSummary = {
  freightTotal: 0,
  ramplaRentTotal: 0,
  commissionTotal: 0,
  realExpensesTotal: 0,
  utilityTotal: 0,
}

test('utilityLabels usa los rótulos es-CL aprobados de la sección Utilidad', () => {
  deepStrictEqual(utilityLabels, {
    title: 'Utilidad',
    month: 'Mes',
    summary: 'Resumen de utilidad',
    freightTotal: 'Valor de fletes',
    ramplaRentTotal: 'Arriendo de rampla',
    commissionTotal: 'Comisión',
    realExpensesTotal: 'Gastos reales',
    utility: 'Utilidad',
    detail: 'Detalle por flete',
    sinFecha: 'Sin fecha',
    emptyMonth: 'No hay fletes entregados en este mes',
    pendingNote: 'Los fletes sin valor del flete quedan pendientes y fuera de los totales.',
    sinFechaNote: 'Los fletes sin fecha de entrega quedan fuera de los totales mensuales.',
    freightValue: 'Valor del flete',
    ramplaRent: 'Arriendo de rampla (13%)',
    commission: 'Comisión (10%)',
    realExpenses: 'Gastos reales',
    missingFreight: 'Falta especificar',
  })
})

test('el ejemplo S13: $1.000.000 de flete, $130.000 de rampla, $87.000 de comisión, $783.000 de resultado y $533.000 de utilidad con $250.000 de gastos reales', () => {
  const trip = sampleTrip({
    id: 'flete-ejemplo',
    deliveryDate: '2026-12-15',
    origin: 'Maipú',
    destination: 'Rancagua',
    freightValue: 1000000,
    advances: [sampleAdvance({ id: 'abono', date: '2026-12-14', amount: 100000 })],
    fuelLoads: [
      sampleFuelLoad({ id: 'carga-1', amount: 150000, paymentMethod: 'cash' }),
      sampleFuelLoad({ id: 'carga-2', amount: 50000, paymentMethod: 'shell' }),
    ],
  })
  const expenses = [
    sampleExpense({
      id: 'peaje',
      tripId: 'flete-ejemplo',
      date: '2026-11-20',
      concept: 'Peaje',
      amount: 30000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'lavado',
      tripId: 'flete-ejemplo',
      date: '2026-12-01',
      concept: 'Lavado',
      amount: 20000,
      category: 'other',
    }),
  ]

  const report = utilityReportOf([trip], expenses, december)

  deepStrictEqual(report.summary, {
    freightTotal: 1000000,
    ramplaRentTotal: 130000,
    commissionTotal: 87000,
    realExpensesTotal: 250000,
    utilityTotal: 533000,
  })
  deepStrictEqual(report.trips, [
    {
      tripId: 'flete-ejemplo',
      label: 'Maipú → Rancagua',
      deliveryDate: '2026-12-15',
      freightValue: 1000000,
      ramplaRent: 130000,
      commission: 87000,
      result: 783000,
      realExpenses: 250000,
      utility: 533000,
      pending: false,
    },
  ])
  deepStrictEqual(report.undatedTrips, [])
})

test('la utilidad suma varios fletes del mes con sus propios gastos reales', () => {
  const trips = [
    sampleTrip({
      id: 'flete-a',
      deliveryDate: '2026-12-10',
      origin: 'Maipú',
      destination: 'Rancagua',
      freightValue: 1000000,
      fuelLoads: [sampleFuelLoad({ id: 'carga-a', amount: 80000 })],
    }),
    sampleTrip({
      id: 'flete-b',
      deliveryDate: '2026-12-12',
      origin: 'Santiago',
      destination: 'Temuco',
      freightValue: 2000000,
      fuelLoads: [sampleFuelLoad({ id: 'carga-b', amount: 60000 })],
    }),
  ]
  const expenses = [
    sampleExpense({
      id: 'peaje-b',
      tripId: 'flete-b',
      amount: 40000,
      category: 'toll',
    }),
  ]

  const report = utilityReportOf(trips, expenses, december)

  deepStrictEqual(report.summary, {
    freightTotal: 3000000,
    ramplaRentTotal: 390000,
    commissionTotal: 261000,
    realExpensesTotal: 180000,
    utilityTotal: 2169000,
  })
  deepStrictEqual(
    report.trips.map((trip) => ({ tripId: trip.tripId, utility: trip.utility })),
    [
      { tripId: 'flete-a', utility: 703000 },
      { tripId: 'flete-b', utility: 1466000 },
    ],
  )
})

test('el 13% de rampla y el 10% de comisión redondean al peso en cada flete', () => {
  const trips = [
    sampleTrip({
      id: 'flete-1005',
      deliveryDate: '2026-12-10',
      freightValue: 1005,
    }),
    sampleTrip({
      id: 'flete-1001',
      deliveryDate: '2026-12-11',
      freightValue: 1001,
    }),
  ]

  const report = utilityReportOf(trips, [], december)

  deepStrictEqual(
    report.trips.map((trip) => ({
      tripId: trip.tripId,
      ramplaRent: trip.ramplaRent,
      commission: trip.commission,
      result: trip.result,
      utility: trip.utility,
    })),
    [
      {
        tripId: 'flete-1005',
        ramplaRent: 131,
        commission: 87,
        result: 787,
        utility: 787,
      },
      {
        tripId: 'flete-1001',
        ramplaRent: 130,
        commission: 87,
        result: 784,
        utility: 784,
      },
    ],
  )
})

test('un gasto con fecha de otro mes se agrupa en el mes de la fecha de entrega de su flete', () => {
  const trip = sampleTrip({
    id: 'flete-diciembre',
    deliveryDate: '2026-12-10',
    freightValue: 1000000,
    fuelLoads: [sampleFuelLoad({ id: 'carga', amount: 50000 })],
  })
  const expenses = [
    sampleExpense({
      id: 'gasto-noviembre',
      tripId: 'flete-diciembre',
      date: '2026-11-28',
      concept: 'Peaje',
      amount: 25000,
      category: 'toll',
    }),
  ]

  deepStrictEqual(utilityReportOf([trip], expenses, december).summary, {
    freightTotal: 1000000,
    ramplaRentTotal: 130000,
    commissionTotal: 87000,
    realExpensesTotal: 75000,
    utilityTotal: 708000,
  })
  deepStrictEqual(utilityReportOf([trip], expenses, november).trips, [])
  deepStrictEqual(utilityReportOf([trip], expenses, november).summary, zeroSummary)
})

test('un mes distinto o vacío no incluye los fletes de otro mes y devuelve totales en cero', () => {
  const trip = sampleTrip({
    id: 'flete-diciembre',
    deliveryDate: '2026-12-10',
    freightValue: 1000000,
  })

  const otherMonth = utilityReportOf([trip], [], november)
  deepStrictEqual(otherMonth.trips, [])
  deepStrictEqual(otherMonth.summary, zeroSummary)

  const emptyMonth = utilityReportOf([trip], [], '2027-01')
  deepStrictEqual(emptyMonth.trips, [])
  deepStrictEqual(emptyMonth.summary, zeroSummary)
})

test('los fletes sin fecha de entrega quedan en Sin fecha y fuera de los totales mensuales', () => {
  const trip = sampleTrip({
    id: 'flete-sin-fecha',
    deliveryDate: null,
    origin: 'Sin',
    destination: 'Fecha',
    freightValue: 1000000,
    fuelLoads: [sampleFuelLoad({ id: 'carga', amount: 80000 })],
  })
  const invalidDateTrip = sampleTrip({
    id: 'flete-fecha-invalida',
    deliveryDate: '2026-02-30',
    freightValue: 500000,
  })

  const report = utilityReportOf([trip, invalidDateTrip], [], december)

  deepStrictEqual(report.trips, [])
  deepStrictEqual(report.summary, zeroSummary)
  deepStrictEqual(
    report.undatedTrips.map((entry) => ({
      tripId: entry.tripId,
      deliveryDate: entry.deliveryDate,
      utility: entry.utility,
      pending: entry.pending,
    })),
    [
      {
        tripId: 'flete-sin-fecha',
        deliveryDate: '',
        utility: 703000,
        pending: false,
      },
      {
        tripId: 'flete-fecha-invalida',
        deliveryDate: '',
        utility: 391500,
        pending: false,
      },
    ],
  )
})

test('los fletes sin valor del flete o con valor cero o negativo quedan pendientes y fuera de los totales', () => {
  const valid = sampleTrip({
    id: 'flete-valido',
    deliveryDate: '2026-12-10',
    origin: 'Maipú',
    destination: 'Rancagua',
    freightValue: 1000000,
    fuelLoads: [sampleFuelLoad({ id: 'carga-valida', amount: 10000 })],
  })
  const pendingTrips = [
    sampleTrip({
      id: 'flete-nulo',
      deliveryDate: '2026-12-11',
      freightValue: null,
      fuelLoads: [sampleFuelLoad({ id: 'carga-nula', amount: 500000 })],
    }),
    sampleTrip({
      id: 'flete-cero',
      deliveryDate: '2026-12-12',
      freightValue: 0,
    }),
    sampleTrip({
      id: 'flete-negativo',
      deliveryDate: '2026-12-13',
      freightValue: -100,
    }),
  ]
  const expenses = [
    sampleExpense({
      id: 'gasto-pendiente',
      tripId: 'flete-nulo',
      amount: 700000,
      category: 'toll',
    }),
  ]

  const report = utilityReportOf([valid, ...pendingTrips], expenses, december)

  deepStrictEqual(report.summary, {
    freightTotal: 1000000,
    ramplaRentTotal: 130000,
    commissionTotal: 87000,
    realExpensesTotal: 10000,
    utilityTotal: 773000,
  })
  strictEqual(report.trips.length, 4)
  deepStrictEqual(
    report.trips.map((trip) => ({
      tripId: trip.tripId,
      pending: trip.pending,
      freightValue: trip.freightValue,
      ramplaRent: trip.ramplaRent,
      commission: trip.commission,
      result: trip.result,
      realExpenses: trip.realExpenses,
      utility: trip.utility,
    })),
    [
      {
        tripId: 'flete-valido',
        pending: false,
        freightValue: 1000000,
        ramplaRent: 130000,
        commission: 87000,
        result: 783000,
        realExpenses: 10000,
        utility: 773000,
      },
      {
        tripId: 'flete-nulo',
        pending: true,
        freightValue: null,
        ramplaRent: null,
        commission: null,
        result: null,
        realExpenses: 1200000,
        utility: null,
      },
      {
        tripId: 'flete-cero',
        pending: true,
        freightValue: null,
        ramplaRent: null,
        commission: null,
        result: null,
        realExpenses: 0,
        utility: null,
      },
      {
        tripId: 'flete-negativo',
        pending: true,
        freightValue: null,
        ramplaRent: null,
        commission: null,
        result: null,
        realExpenses: 0,
        utility: null,
      },
    ],
  )
})

test('los gastos reales suman cargas de combustible, peajes y otros; ignoran combustible legado y no restan abonos', () => {
  const trip = sampleTrip({
    id: 'flete-gastos',
    deliveryDate: '2026-12-10',
    freightValue: 1000000,
    fuelLoads: [
      sampleFuelLoad({ id: 'carga-1', amount: 80000, paymentMethod: 'cash' }),
      sampleFuelLoad({ id: 'carga-2', amount: 20000, paymentMethod: 'copec' }),
    ],
    advances: [sampleAdvance({ id: 'abono', date: '2026-12-05', amount: 100000 })],
  })
  const expenses = [
    sampleExpense({
      id: 'peaje',
      tripId: 'flete-gastos',
      date: '2026-12-11',
      amount: 30000,
      category: 'toll',
    }),
    sampleExpense({
      id: 'repuesto',
      tripId: 'flete-gastos',
      date: '2026-12-12',
      amount: 10000,
      category: 'parts',
    }),
    sampleExpense({
      id: 'comida',
      tripId: 'flete-gastos',
      date: '2026-12-12',
      amount: 5000,
      category: 'food',
    }),
    sampleExpense({
      id: 'legado-combustible',
      tripId: 'flete-gastos',
      date: '2026-12-10',
      amount: 999999,
      category: normalizeExpenseCategory('fuel'),
    }),
    sampleExpense({
      id: 'ajeno',
      tripId: 'otro-flete',
      date: '2026-12-10',
      amount: 77777,
      category: 'other',
    }),
  ]

  const report = utilityReportOf([trip], expenses, december)

  deepStrictEqual(report.trips[0] && {
    realExpenses: report.trips[0].realExpenses,
    utility: report.trips[0].utility,
  }, {
    realExpenses: 145000,
    utility: 638000,
  })
  deepStrictEqual(report.summary, {
    freightTotal: 1000000,
    ramplaRentTotal: 130000,
    commissionTotal: 87000,
    realExpensesTotal: 145000,
    utilityTotal: 638000,
  })
})
