import { expect, test } from '../fixtures'
import { seedApiTripsWithExpenses, seedExpense, seedTrip } from '../support'

/**
 * «Mis gastos» — resumen mensual.
 *
 * Cubre el cálculo del resumen mensual (cargas, combustible, peajes y otros, total gastado y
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
    origin: 'Santiago',
    destination: 'Temuco',
    fuelLoads: [
      { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000 },
      { id: 'carga-2', odometer: 120400, liters: 40, amount: 43000 },
    ],
    advances: [
      { id: 'abono-1', date: '2026-12-10', concept: 'Abono', amount: 300000 },
      { id: 'abono-2', date: '2026-12-11', concept: 'Abono', amount: 130000 },
    ],
  })
  const decStartTrip = seedTrip({
    id: 'diciembre-inicio',
    date: '2026-12-01',
    origin: 'Valparaíso',
    destination: 'Santiago',
    fuelLoads: [{ id: 'carga-3', odometer: 120500, liters: 15, amount: 7600 }],
    advances: [{ id: 'abono-3', date: '2026-12-01', concept: 'Abono', amount: 50000 }],
  })
  const novTrip = seedTrip({
    id: 'noviembre',
    date: '2026-11-30',
    origin: 'Rancagua',
    destination: 'Talca',
    fuelLoads: [{ id: 'carga-4', odometer: 120000, liters: 100, amount: 100000 }],
    advances: [{ id: 'abono-4', date: '2026-11-30', concept: 'Abono', amount: 999999 }],
  })
  const janTrip = seedTrip({
    id: 'enero',
    date: '2027-01-01',
    origin: 'Talca',
    destination: 'Concepción',
    fuelLoads: [{ id: 'carga-5', odometer: 120000, liters: 50, amount: 50000 }],
    advances: [{ id: 'abono-5', date: '2027-01-01', concept: 'Abono', amount: 888888 }],
  })

  await seedApiTripsWithExpenses(
    page,
    request,
    [decTrip, decStartTrip, novTrip, janTrip],
    [
      // Gasto de combustible con fecha vacía: hereda la fecha del flete (10-12) y entra al mes.
      seedExpense({
        id: 'gasto-combustible-flete',
        tripId: 'diciembre',
        date: '',
        concept: 'Bencina bidón',
        amount: 8000,
        category: 'fuel',
      }),
      // Gasto de combustible general dentro del mes.
      seedExpense({
        id: 'gasto-combustible-general',
        tripId: null,
        date: '2026-12-05',
        concept: 'Combustible generador',
        amount: 1000,
        category: 'fuel',
      }),
      // Peaje con fecha vacía: hereda la del flete y suma a Peajes y otros.
      seedExpense({
        id: 'gasto-peaje',
        tripId: 'diciembre',
        date: '',
        concept: 'Peaje Angostura',
        amount: 18400,
        category: 'toll',
        needsReview: true,
      }),
      // Gasto de otros dentro del mes.
      seedExpense({
        id: 'gasto-otros',
        tripId: null,
        date: '2026-12-15',
        concept: 'Colación',
        amount: 9500,
        category: 'other',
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
      // Gasto general de enero: queda fuera.
      seedExpense({
        id: 'gasto-enero',
        tripId: null,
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

  // Cargas de diciembre: 138.000 + 7.600 = 145.600; litros 80 + 40 + 15 = 135 L.
  // Gastos combustible del mes: 8.000 (hereda 10-12) + 1.000 = 9.000.
  // Peajes y otros del mes: 18.400 (hereda 10-12) + 9.500 = 27.900.
  // Total gastado: 145.600 + 9.000 + 27.900 = 182.500.
  // Abonos de fletes de diciembre: 300.000 + 130.000 + 50.000 = 480.000.
  await expect(summary.getByText('Total gastado este mes', { exact: true })).toBeVisible()
  await expect(summary.getByText('$182.500', { exact: true })).toBeVisible()
  await expect(summary.getByText('Abonos recibidos: $480.000', { exact: true })).toBeVisible()
  await expect(summary.getByText('Combustible (135 L)', { exact: true })).toBeVisible()
  await expect(summary.getByText('$154.600', { exact: true })).toBeVisible()
  await expect(summary.getByText('Peajes y otros', { exact: true })).toBeVisible()
  await expect(summary.getByText('$27.900', { exact: true })).toBeVisible()

  // Los bordes excluidos no contaminan los importes del mes.
  for (const excluded of ['$999.999', '$888.888', '$430.000', 'Combustible (250 L)']) {
    await expect(summary.getByText(excluded, { exact: true })).toHaveCount(0)
  }

  // El subtítulo de escritorio usa el período dinámico en es-CL.
  await expect(
    page.getByText(
      'Resumen de combustible, peajes y otros gastos asociados a tus fletes de diciembre de 2026.',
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
    origin: 'Santiago',
    destination: 'Temuco',
    fuelLoads: [
      { id: 'carga-1', odometer: 120100, liters: 325000.4, amount: 95000 },
      { id: 'carga-2', odometer: 120400, liters: 250.4, amount: 43000 },
    ],
  })
  const novTrip = seedTrip({
    id: 'litros-noviembre',
    date: '2026-11-30',
    origin: 'Rancagua',
    destination: 'Talca',
    fuelLoads: [{ id: 'carga-3', odometer: 120000, liters: 999999, amount: 100000 }],
  })

  await seedApiTripsWithExpenses(page, request, [decTrip, novTrip])
  await page.goto('/gastos')

  const summary = page.getByRole('complementary', { name: 'Resumen mensual' })
  await expect(summary).toBeVisible()

  // Suma cruda 325.000,4 + 250,4 = 325.250,8 → un solo redondeo a 325.251 → 325.251 L.
  // Redondear carga por carga daría 325.250 L; el flete de noviembre no entra sin filtros.
  await expect(summary.getByText('Combustible (325.251 L)', { exact: true })).toBeVisible()
  await expect(summary.getByText('Combustible (325.250 L)', { exact: true })).toHaveCount(0)
  await expect(summary.getByText('Combustible (1.325.249 L)', { exact: true })).toHaveCount(0)
})
