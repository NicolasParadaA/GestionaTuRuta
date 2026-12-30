import { expect, test } from '../fixtures'
import { mainRows, seedApiTripsWithExpenses, seedExpense, seedTrip } from '../support'

/**
 * «Mis gastos» — lista unificada de movimientos.
 *
 * Cubre los filtros combinables de la pantalla (rango de fechas, categoría, método de pago y
 * «Limpiar filtros»), el estado vacío accesible de un filtro sin coincidencias, el orden por
 * fecha con sus metadatos, iconos y «Por revisar», el formato de fecha móvil/escritorio y la
 * apertura por teclado de un flete desde una carga de combustible.
 */

test('los filtros combinables recortan la lista, se combinan y Limpiar filtros vuelve al mes actual', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-a',
        date: '2026-12-10',
        deliveryDate: '2026-12-10',
        origin: 'Santiago',
        destination: 'Temuco',
        fuelLoads: [
          { id: 'carga-a', odometer: 120100, liters: 95, amount: 102600, paymentMethod: 'cash' },
        ],
      }),
    ],
    [
      seedExpense({
        id: 'gasto-peaje',
        tripId: 'flete-a',
        date: '',
        concept: 'Peaje Angostura',
        amount: 18400,
        category: 'toll',
      }),
      seedExpense({
        id: 'gasto-otros',
        tripId: 'flete-a',
        date: '2026-12-12',
        concept: 'Colación',
        amount: 9500,
        category: 'food',
      }),
    ],
  )

  await page.goto('/gastos')
  const rows = mainRows(page)
  const filters = page.getByRole('group', { name: 'Filtrar gastos' })
  const from = filters.getByLabel('Desde', { exact: true })
  const to = filters.getByLabel('Hasta', { exact: true })
  const query = filters.getByLabel('Categoría', { exact: true })
  const method = filters.getByLabel('Método de pago', { exact: true })
  const clear = filters.getByRole('button', { name: 'Limpiar filtros', exact: true })

  await expect(rows).toHaveCount(3)
  await expect(from).toHaveValue('2026-12-01')
  await expect(to).toHaveValue('2026-12-31')
  await expect(query).toHaveValue('')
  await expect(method).toHaveValue('all')
  await expect(method.locator('option')).toHaveText([
    'Todos los métodos',
    'Efectivo',
    'Falta especificar',
  ])
  await expect(clear).toBeDisabled()

  await query.fill('Peaje')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Peajes')

  await method.selectOption({ label: 'Efectivo' })
  await expect(rows).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveText(
    'No hay movimientos que coincidan con este filtro.',
  )

  await query.fill('')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Diésel')
  await expect(rows.first()).toContainText('Efectivo')

  await method.selectOption({ label: 'Falta especificar' })
  await expect(rows).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveText(
    'No hay movimientos que coincidan con este filtro.',
  )

  await clear.click()
  await expect(from).toHaveValue('2026-12-01')
  await expect(to).toHaveValue('2026-12-31')
  await expect(query).toHaveValue('')
  await expect(method).toHaveValue('all')
  await expect(clear).toBeDisabled()
  await expect(rows).toHaveCount(3)
})

test('un filtro sin coincidencias muestra un estado vacío accesible', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'flete-a',
      date: '2026-12-10',
      deliveryDate: '2026-12-10',
      origin: 'Santiago',
      destination: 'Temuco',
      fuelLoads: [
        { id: 'carga-a', odometer: 120100, liters: 95, amount: 102600, paymentMethod: 'cash' },
      ],
    }),
  ])
  await page.goto('/gastos')

  await expect(mainRows(page)).toHaveCount(1)
  await page
    .getByRole('group', { name: 'Filtrar gastos' })
    .getByLabel('Categoría', { exact: true })
    .fill('Inexistente')

  await expect(mainRows(page)).toHaveCount(0)
  const empty = page.getByRole('status')
  await expect(empty).toBeVisible()
  await expect(empty).toHaveText('No hay movimientos que coincidan con este filtro.')
})

test('los movimientos se ordenan por fecha y muestran título, metadatos, iconos, Por revisar y fecha móvil/escritorio', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-a',
        date: '2026-12-10',
        deliveryDate: '2026-12-10',
        origin: 'Santiago',
        destination: 'Temuco',
        fuelLoads: [
          { id: 'carga-a', odometer: 120100, liters: 95, amount: 102600, paymentMethod: 'cash' },
        ],
      }),
      seedTrip({
        id: 'flete-b',
        date: '2026-12-05',
        deliveryDate: '2026-12-05',
        origin: 'Valparaíso',
        destination: 'Santiago',
        fuelLoads: [
          { id: 'carga-b', odometer: 120200, liters: 40, amount: 43000, paymentMethod: 'cash' },
        ],
      }),
      seedTrip({
        id: 'flete-sin-ruta',
        date: '2026-12-01',
        deliveryDate: '2026-12-01',
      }),
    ],
    [
      seedExpense({
        id: 'gasto-peaje',
        tripId: 'flete-a',
        date: '',
        concept: 'Peaje Angostura',
        amount: 18400,
        category: 'toll',
        needsReview: true,
      }),
      seedExpense({
        id: 'gasto-colacion',
        tripId: 'flete-sin-ruta',
        date: '2026-12-12',
        concept: 'Colación San Fernando',
        amount: 9500,
        category: 'food',
      }),
    ],
  )

  await page.goto('/gastos')
  const rows = mainRows(page)
  await expect(rows).toHaveCount(4)

  // 1: gasto del 12-12 en un flete sin ruta, sin Por revisar; icono de alimentación.
  const colacion = rows.nth(0)
  await expect(colacion.getByRole('button')).toBeVisible()
  await expect(colacion.getByText('Alimentación', { exact: true })).toBeVisible()
  await expect(colacion.getByText('12-12-2026', { exact: true })).toBeVisible()
  await expect(colacion.getByText('$9.500', { exact: true })).toBeVisible()
  await expect(colacion.locator('i.pi-shopping-bag')).toBeVisible()
  await expect(colacion.getByText('Por revisar', { exact: true })).toHaveCount(0)

  // 2: carga de combustible del flete A (empate 10-12 antes que el gasto).
  const fuelA = rows.nth(1)
  await expect(fuelA.getByRole('link')).toBeVisible()
  await expect(fuelA.getByText('Diésel', { exact: true })).toBeVisible()
  await expect(
    fuelA.getByText('10-12-2026 · Santiago → Temuco · 95 L · Efectivo', { exact: true }),
  ).toBeVisible()
  await expect(fuelA.getByText('$102.600', { exact: true })).toBeVisible()
  await expect(fuelA.locator('i.pi-bolt')).toBeVisible()

  // 3: peaje con fecha heredada de la entrega del flete A y marca «Por revisar».
  const peaje = rows.nth(2)
  await expect(peaje.getByRole('button')).toBeVisible()
  await expect(peaje.getByText('Peajes', { exact: true })).toBeVisible()
  const peajeMeta = peaje.getByText('10-12-2026 · Santiago → Temuco · Por revisar', {
    exact: true,
  })
  await expect(peajeMeta).toBeVisible()
  await expect(peajeMeta).toHaveClass(/text-amber-700/)
  await expect(peaje.getByText('$18.400', { exact: true })).toBeVisible()
  await expect(peaje.locator('i.pi-ticket')).toBeVisible()

  // 4: carga del flete B del 05-12.
  const fuelB = rows.nth(3)
  await expect(fuelB.getByText('Diésel', { exact: true })).toBeVisible()
  await expect(
    fuelB.getByText('05-12-2026 · Valparaíso → Santiago · 40 L · Efectivo', { exact: true }),
  ).toBeVisible()
  await expect(fuelB.getByText('$43.000', { exact: true })).toBeVisible()

  // En móvil las fechas de la lista usan DD-MM.
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(rows.nth(0).getByText('12-12', { exact: true })).toBeVisible()
  await expect(
    rows.nth(1).getByText('10-12 · Santiago → Temuco · 95 L · Efectivo', { exact: true }),
  ).toBeVisible()
  await expect(
    rows.nth(2).getByText('10-12 · Santiago → Temuco · Por revisar', { exact: true }),
  ).toBeVisible()
  await expect(
    rows.nth(3).getByText('05-12 · Valparaíso → Santiago · 40 L · Efectivo', { exact: true }),
  ).toBeVisible()
})

test('una fila de combustible abre el flete asociado con teclado', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'flete-combustible',
      date: '2026-12-10',
      deliveryDate: '2026-12-10',
      origin: 'Santiago',
      destination: 'Temuco',
      fuelLoads: [
        { id: 'carga-a', odometer: 120100, liters: 95, amount: 102600, paymentMethod: 'cash' },
      ],
    }),
  ])
  await page.goto('/gastos')

  const fuelRow = mainRows(page).getByRole('link', { name: /Diésel/ })
  await expect(fuelRow).toBeVisible()
  await fuelRow.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/fletes/flete-combustible/editar')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
})
