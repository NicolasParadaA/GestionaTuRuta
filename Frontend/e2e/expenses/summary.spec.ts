import { expect, test } from '../fixtures'
import { seedApiTripsWithExpenses, seedExpense, seedTrip } from '../support'

/**
 * «Mis gastos» — resumen mensual.
 *
 * Cubre el cálculo del resumen mensual (cargas, combustible, gastos por categoría, total gastado y
 * abonos recibidos) y los bordes del mes calendario: lo que cae antes o después queda fuera.
 *
 * El reloj se fija en diciembre de 2026 antes de navegar: el resumen y el período visible
 * dependen de la fecha local y no pueden cambiar a medianoche ni al cruzar el mes.
 */

test('el resumen mensual calcula cargas, gastos, abonos y bordes del mes calendario actual', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })

  const decTrip = seedTrip({
    id: 'diciembre',
    date: '2026-12-10',
    deliveryDate: '2026-12-10',
    origin: 'Santiago',
    destination: 'Temuco',
    fuelLoads: [
      { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000, paymentMethod: 'cash' },
      { id: 'carga-2', odometer: 120400, liters: 40, amount: 43000, paymentMethod: 'shell' },
    ],
    advances: [
      {
        id: 'abono-1',
        date: '2026-12-10',
        concept: 'Abono',
        amount: 300000,
        category: 'toll',
      },
      {
        id: 'abono-2',
        date: '2026-12-11',
        concept: 'Abono',
        amount: 130000,
        category: 'toll',
      },
    ],
  })
  const decStartTrip = seedTrip({
    id: 'diciembre-inicio',
    date: '2026-12-01',
    deliveryDate: '2026-12-01',
    origin: 'Valparaíso',
    destination: 'Santiago',
    fuelLoads: [
      { id: 'carga-3', odometer: 120500, liters: 15, amount: 7600, paymentMethod: 'cash' },
    ],
    advances: [
      {
        id: 'abono-3',
        date: '2026-12-01',
        concept: 'Abono',
        amount: 50000,
        category: 'toll',
      },
    ],
  })
  const novTrip = seedTrip({
    id: 'noviembre',
    date: '2026-11-30',
    deliveryDate: '2026-11-30',
    origin: 'Rancagua',
    destination: 'Talca',
    fuelLoads: [
      { id: 'carga-4', odometer: 120000, liters: 100, amount: 100000, paymentMethod: 'cash' },
    ],
    advances: [
      {
        id: 'abono-4',
        date: '2026-11-30',
        concept: 'Abono',
        amount: 999999,
        category: 'toll',
      },
    ],
  })
  const janTrip = seedTrip({
    id: 'enero',
    date: '2027-01-01',
    deliveryDate: '2027-01-01',
    origin: 'Talca',
    destination: 'Concepción',
    fuelLoads: [
      { id: 'carga-5', odometer: 120000, liters: 50, amount: 50000, paymentMethod: 'cash' },
    ],
    advances: [
      {
        id: 'abono-5',
        date: '2027-01-01',
        concept: 'Abono',
        amount: 888888,
        category: 'toll',
      },
    ],
  })

  await seedApiTripsWithExpenses(
    page,
    request,
    [decTrip, decStartTrip, novTrip, janTrip],
    [
      // Peaje con fecha vacía: hereda la del flete y suma a Gastos por categoría.
      seedExpense({
        id: 'gasto-peaje',
        tripId: 'diciembre',
        date: '',
        concept: 'Peaje Angostura',
        amount: 18400,
        category: 'toll',
        needsReview: true,
      }),
      // Gasto de alimentación dentro del mes.
      seedExpense({
        id: 'gasto-otros',
        tripId: 'diciembre',
        date: '2026-12-15',
        concept: 'Colación',
        amount: 9500,
        category: 'food',
      }),
      // Gasto de un flete de noviembre con fecha vacía: queda fuera del mes de diciembre.
      seedExpense({
        id: 'gasto-noviembre',
        tripId: 'noviembre',
        date: '',
        concept: 'Peaje noviembre',
        amount: 7000,
        category: 'toll',
      }),
      // Gasto de enero: queda fuera.
      seedExpense({
        id: 'gasto-enero',
        tripId: 'enero',
        date: '2027-01-01',
        concept: 'Permiso',
        amount: 20000,
        category: 'other',
      }),
    ],
  )

  await page.goto('/gastos')

  const summary = page.getByRole('complementary', { name: 'Resumen mensual' })
  await expect(summary).toBeVisible()

  // Cargas de diciembre computables: 95.000 + 7.600 = 102.600; litros 80 + 15 = 95 L.
  // La carga Shell de crédito (43.000 / 40 L) queda excluida del resumen.
  // Gastos por categoría del mes: 18.400 (hereda 10-12) + 9.500 = 27.900.
  // Total gastado: 102.600 + 27.900 = 130.500 (las cargas no se duplican como gasto).
  // Abonos de fletes de diciembre: 300.000 + 130.000 + 50.000 = 480.000.
  await expect(summary.getByText('Total gastado este mes', { exact: true })).toBeVisible()
  await expect(summary.getByText('$130.500', { exact: true })).toBeVisible()
  await expect(summary.getByText('Abonos recibidos: $480.000', { exact: true })).toBeVisible()
  await expect(summary.getByText('Combustible (95 L)', { exact: true })).toBeVisible()
  await expect(summary.getByText('$102.600', { exact: true })).toBeVisible()
  await expect(summary.getByText('Gastos por categoría', { exact: true })).toBeVisible()
  await expect(summary.getByText('$27.900', { exact: true })).toBeVisible()

  // Los bordes excluidos y la carga de crédito no contaminan los importes del mes.
  for (const excluded of [
    '$999.999',
    '$888.888',
    '$430.000',
    '$43.000',
    'Combustible (135 L)',
    'Combustible (250 L)',
  ]) {
    await expect(summary.getByText(excluded, { exact: true })).toHaveCount(0)
  }

  // El subtítulo de escritorio usa el período dinámico en es-CL.
  await expect(
    page.getByText(
      'Resumen de combustible y gastos por categoría asociados a tus fletes de diciembre de 2026.',
      { exact: true },
    ),
  ).toBeVisible()
})

test('el agregado de litros de Mis gastos usa el mes actual y redondea una sola vez con miles es-CL', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })

  const decTrip = seedTrip({
    id: 'litros-diciembre',
    date: '2026-12-10',
    deliveryDate: '2026-12-10',
    origin: 'Santiago',
    destination: 'Temuco',
    fuelLoads: [
      { id: 'carga-1', odometer: 120100, liters: 325000.4, amount: 95000, paymentMethod: 'cash' },
      { id: 'carga-2', odometer: 120400, liters: 250.4, amount: 43000, paymentMethod: 'shell' },
    ],
  })
  const novTrip = seedTrip({
    id: 'litros-noviembre',
    date: '2026-11-30',
    deliveryDate: '2026-11-30',
    origin: 'Rancagua',
    destination: 'Talca',
    fuelLoads: [
      { id: 'carga-3', odometer: 120000, liters: 999999, amount: 100000, paymentMethod: 'copec' },
    ],
  })

  await seedApiTripsWithExpenses(page, request, [decTrip, novTrip])
  await page.goto('/gastos')

  const summary = page.getByRole('complementary', { name: 'Resumen mensual' })
  await expect(summary).toBeVisible()

  // La carga Shell de crédito (250,4 L) no suma; queda 325.000,4 L, que redondea a 325.000 L.
  // El flete de noviembre con Copec de crédito tampoco entra sin filtros.
  await expect(summary.getByText('Combustible (325.000 L)', { exact: true })).toBeVisible()
  await expect(summary.getByText('Combustible (325.001 L)', { exact: true })).toHaveCount(0)
  await expect(summary.getByText('Combustible (325.251 L)', { exact: true })).toHaveCount(0)
  await expect(summary.getByText('Combustible (1.325.249 L)', { exact: true })).toHaveCount(0)
})
