import { expect, test } from './fixtures'
import { seedApiTripsWithExpenses, seedExpense, seedTrip } from './support'

/**
 * T12 — Saldo mensual con arrastre (S11).
 *
 * Cubre el saldo del mes actual en Inicio, el detalle con arrastre positivo/negativo en
 * «Mis gastos», el formato es-CL de negativos en rojo y el rango de fechas activo con los
 * movimientos sin fecha fuera de los totales. El reloj queda fijo en diciembre de 2026.
 */

test('Inicio muestra el saldo del mes actual con arrastre y conserva el contenido existente', async ({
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
        date: '2026-11-18',
        deliveryDate: '2026-11-20',
        origin: 'Santiago',
        destination: 'Rancagua',
        fuelLoads: [
          { id: 'carga-nov', odometer: 100000, liters: 80, amount: 30000, paymentMethod: 'cash' },
        ],
        advances: [
          {
            id: 'abono-nov',
            date: '2026-11-10',
            concept: 'Abono',
            amount: 100000,
            category: 'toll',
          },
        ],
      }),
      seedTrip({
        id: 'flete-diciembre',
        date: '2026-12-08',
        deliveryDate: '2026-12-10',
        origin: 'Maipú',
        destination: 'Valparaíso',
        fuelLoads: [
          { id: 'carga-dic', odometer: 120000, liters: 50, amount: 50000, paymentMethod: 'shell' },
        ],
        advances: [
          {
            id: 'abono-dic',
            date: '2026-12-05',
            concept: 'Abono',
            amount: 200000,
            category: 'toll',
          },
          {
            id: 'abono-heredado',
            date: '',
            concept: 'Abono sin fecha propia',
            amount: 15000,
            category: 'toll',
          },
        ],
      }),
    ],
    [
      seedExpense({
        id: 'peaje-noviembre',
        tripId: 'flete-noviembre',
        date: '',
        concept: 'Peaje noviembre',
        amount: 10000,
        category: 'toll',
      }),
      seedExpense({
        id: 'colacion-diciembre',
        tripId: 'flete-diciembre',
        date: '2026-12-12',
        concept: 'Colación',
        amount: 20000,
        category: 'other',
      }),
      seedExpense({
        id: 'peaje-diciembre',
        tripId: 'flete-diciembre',
        date: '',
        concept: 'Peaje diciembre',
        amount: 5000,
        category: 'toll',
      }),
    ],
  )
  await page.goto('/')

  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { level: 2, name: '¿Qué quieres hacer hoy?' })).toBeVisible()
  await expect(main.getByRole('link', { name: 'Ver mis gastos', exact: true })).toBeVisible()

  const balance = main.getByRole('region', { name: 'Saldo del mes' })
  await expect(balance).toBeVisible()
  await expect(balance.getByRole('heading', { level: 2, name: 'Saldo del mes' })).toBeVisible()

  // Noviembre dejó $60.000 de sobrante; diciembre suma $215.000 en abonos y $25.000 en gastos
  // (la carga Shell de crédito no participa del saldo).
  await expect(balance.getByText('Saldo inicial', { exact: true })).toBeVisible()
  await expect(balance.getByText('$60.000', { exact: true })).toBeVisible()
  await expect(balance.getByText('Abonos', { exact: true })).toBeVisible()
  await expect(balance.getByText('$215.000', { exact: true })).toBeVisible()
  await expect(balance.getByText('Gastos', { exact: true })).toBeVisible()
  await expect(balance.getByText('$25.000', { exact: true })).toBeVisible()
  await expect(balance).not.toContainText('$75.000')
  await expect(balance.getByText('Saldo final', { exact: true })).toBeVisible()
  await expect(balance.getByText('$250.000', { exact: true })).toBeVisible()
})

test('Mis gastos muestra el detalle del saldo con déficit arrastrado en rojo y formato -$', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-noviembre',
        date: '2026-11-01',
        deliveryDate: '2026-11-10',
        origin: 'Santiago',
        destination: 'Rancagua',
        fuelLoads: [
          { id: 'carga-nov', odometer: 100000, liters: 80, amount: 50000, paymentMethod: 'cash' },
        ],
        advances: [
          {
            id: 'abono-nov',
            date: '2026-11-05',
            concept: 'Abono',
            amount: 10000,
            category: 'toll',
          },
        ],
      }),
      seedTrip({
        id: 'flete-diciembre',
        date: '2026-12-01',
        deliveryDate: '2026-12-10',
        origin: 'Maipú',
        destination: 'Temuco',
        advances: [
          {
            id: 'abono-dic',
            date: '2026-12-05',
            concept: 'Abono',
            amount: 20000,
            category: 'toll',
          },
        ],
      }),
    ],
    [
      seedExpense({
        id: 'gasto-diciembre',
        tripId: 'flete-diciembre',
        date: '2026-12-12',
        concept: 'Lavado',
        amount: 60000,
        category: 'other',
      }),
    ],
  )
  await page.goto('/gastos')

  const summary = page.getByRole('complementary', { name: 'Resumen mensual' })
  await expect(summary.getByText('$60.000', { exact: true }).first()).toBeVisible()

  // Noviembre cerró en -$40.000; diciembre suma $20.000 y resta $60.000: cierra en -$80.000.
  const balance = page.getByRole('complementary', { name: 'Saldo del mes' })
  await expect(balance).toBeVisible()
  await expect(balance.getByRole('heading', { level: 2, name: 'Saldo del mes' })).toBeVisible()
  await expect(balance.getByText('Saldo inicial', { exact: true })).toBeVisible()
  const opening = balance.getByText('-$40.000', { exact: true })
  await expect(opening).toBeVisible()
  await expect(opening, 'el saldo inicial negativo se muestra en rojo').toHaveClass(/text-red-600/)
  await expect(balance.getByText('Abonos', { exact: true })).toBeVisible()
  await expect(balance.getByText('$20.000', { exact: true })).toBeVisible()
  await expect(balance.getByText('Gastos', { exact: true })).toBeVisible()
  await expect(balance.getByText('$60.000', { exact: true })).toBeVisible()
  await expect(balance.getByText('Saldo final', { exact: true })).toBeVisible()
  const closing = balance.getByText('-$80.000', { exact: true })
  await expect(closing).toBeVisible()
  await expect(closing, 'el saldo final negativo se muestra en rojo').toHaveClass(/text-red-600/)
})

test('Mis gastos recalcula el saldo con el rango Desde/Hasta y deja fuera los movimientos Sin fecha', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-octubre',
        date: '2026-10-01',
        deliveryDate: '2026-10-10',
        origin: 'Santiago',
        destination: 'Rancagua',
        fuelLoads: [
          { id: 'carga-oct', odometer: 100000, liters: 80, amount: 20000, paymentMethod: 'cash' },
        ],
        advances: [
          {
            id: 'abono-oct',
            date: '2026-10-05',
            concept: 'Abono',
            amount: 100000,
            category: 'toll',
          },
        ],
      }),
      seedTrip({
        id: 'flete-noviembre',
        date: '2026-11-01',
        deliveryDate: '2026-11-10',
        origin: 'Rancagua',
        destination: 'Talca',
        advances: [
          {
            id: 'abono-nov',
            date: '2026-11-05',
            concept: 'Abono',
            amount: 5000,
            category: 'toll',
          },
        ],
      }),
      seedTrip({
        id: 'flete-diciembre',
        date: '2026-12-01',
        deliveryDate: '2026-12-10',
        origin: 'Talca',
        destination: 'Temuco',
        fuelLoads: [
          { id: 'carga-dic', odometer: 120000, liters: 40, amount: 10000, paymentMethod: 'copec' },
        ],
        advances: [
          {
            id: 'abono-dic',
            date: '2026-12-05',
            concept: 'Abono',
            amount: 30000,
            category: 'toll',
          },
        ],
      }),
      seedTrip({
        id: 'flete-sin-fecha',
        date: '2026-12-01',
        deliveryDate: null,
        origin: 'Sin',
        destination: 'Fecha',
        fuelLoads: [
          { id: 'carga-sin-fecha', odometer: 140000, liters: 500, amount: 99999, paymentMethod: 'cash' },
        ],
        advances: [
          {
            id: 'abono-sin-fecha',
            date: '',
            concept: 'Abono sin fecha',
            amount: 88888,
            category: 'toll',
          },
        ],
      }),
    ],
    [
      seedExpense({
        id: 'peaje-octubre',
        tripId: 'flete-octubre',
        date: '2026-10-15',
        concept: 'Peaje octubre',
        amount: 10000,
        category: 'toll',
      }),
      seedExpense({
        id: 'otro-noviembre',
        tripId: 'flete-noviembre',
        date: '2026-11-20',
        concept: 'Lavado noviembre',
        amount: 25000,
        category: 'other',
      }),
      seedExpense({
        id: 'peaje-sin-fecha',
        tripId: 'flete-sin-fecha',
        date: '',
        concept: 'Peaje sin fecha',
        amount: 77777,
        category: 'toll',
      }),
    ],
  )
  await page.goto('/gastos')

  const filters = page.getByRole('group', { name: 'Filtrar gastos' })
  const from = filters.getByLabel('Desde', { exact: true })
  const to = filters.getByLabel('Hasta', { exact: true })

  // Mes por defecto: noviembre dejó $50.000 de arrastre; diciembre suma $30.000 en abonos y no
  // suma la carga Copec de crédito, así que cierra en $80.000.
  const decemberBalance = page.getByRole('complementary', { name: 'Saldo del mes' })
  await expect(decemberBalance).toBeVisible()
  await expect(decemberBalance.getByText('$50.000', { exact: true })).toBeVisible()
  await expect(decemberBalance.getByText('$30.000', { exact: true })).toBeVisible()
  await expect(decemberBalance.getByText('$0', { exact: true })).toBeVisible()
  await expect(decemberBalance).not.toContainText('$10.000')
  await expect(decemberBalance.getByText('$80.000', { exact: true })).toBeVisible()
  await expect(decemberBalance).not.toContainText('$88.888')
  await expect(decemberBalance).not.toContainText('$99.999')
  await expect(decemberBalance).not.toContainText('$77.777')

  // Rango de noviembre: el saldo inicial arrastra octubre ($70.000) y cierra en $50.000.
  await from.fill('2026-11-01')
  await to.fill('2026-11-30')
  const novemberBalance = page.getByRole('complementary', { name: 'Saldo del período' })
  await expect(novemberBalance).toBeVisible()
  await expect(novemberBalance.getByText('$70.000', { exact: true })).toBeVisible()
  await expect(novemberBalance.getByText('$5.000', { exact: true })).toBeVisible()
  await expect(novemberBalance.getByText('$25.000', { exact: true })).toBeVisible()
  await expect(novemberBalance.getByText('$50.000', { exact: true })).toBeVisible()

  // Sin rango se incluyen todos los movimientos con fecha, pero nunca los Sin fecha.
  // Los gastos con fecha son $20.000 del flete de octubre + $10.000 de peaje + $25.000 de
  // noviembre = $55.000; la carga Copec de crédito de diciembre queda fuera.
  await from.fill('')
  await to.fill('')
  const allDatesBalance = page.getByRole('complementary', { name: 'Saldo del período' })
  await expect(allDatesBalance).toBeVisible()
  await expect(allDatesBalance.getByText('$0', { exact: true })).toBeVisible()
  await expect(allDatesBalance.getByText('$135.000', { exact: true })).toBeVisible()
  await expect(allDatesBalance.getByText('$55.000', { exact: true })).toBeVisible()
  await expect(allDatesBalance.getByText('$80.000', { exact: true })).toBeVisible()
  await expect(allDatesBalance).not.toContainText('$65.000')
  await expect(allDatesBalance).not.toContainText('$88.888')
  await expect(allDatesBalance).not.toContainText('$99.999')
  await expect(allDatesBalance).not.toContainText('$77.777')
})
