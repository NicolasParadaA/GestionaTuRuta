import { expect, test, type Locator } from '../fixtures'
import { boxOf, mainRows, seedApiTripsWithExpenses, seedExpense, seedTrip } from '../support'

/**
 * «Mis gastos» — lista unificada de movimientos.
 *
 * Cubre los chips de filtro por categoría o método de pago (con `aria-pressed` y objetivo táctil
 * de 48 px), el estado vacío accesible de un filtro sin coincidencias, el orden por fecha con sus
 * metadatos, iconos y «Por revisar», el formato de fecha móvil/escritorio y la apertura por teclado
 * de un flete desde una carga de combustible.
 */

test('los chips filtran los movimientos por categoría o método y marcan aria-pressed', async ({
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
        category: 'other',
      }),
    ],
  )

  await page.goto('/gastos')
  const rows = mainRows(page)
  await expect(rows).toHaveCount(3)

  const filters = page.getByRole('group', { name: 'Filtrar gastos' })
  const labels = [
    'Todos',
    'Peajes',
    'Otros',
    'Efectivo',
    'Shell',
    'Copec',
    'Falta especificar',
  ] as const
  const chips = labels.map((label) => filters.getByRole('button', { name: label, exact: true }))
  const [allChip, tollChip, otherChip, cashChip, shellChip, copecChip, missingChip] = chips as [
    Locator,
    Locator,
    Locator,
    Locator,
    Locator,
    Locator,
    Locator,
  ]

  for (const [index, label] of labels.entries()) {
    const chip = chips[index]
    if (chip === undefined) throw new Error(`falta el chip ${label}`)
    await expect(chip, `chip «${label}» visible`).toBeVisible()
    const box = await boxOf(chip)
    expect(box.height, `chip «${label}» de 48 px`).toBeGreaterThanOrEqual(48)
  }

  await expect(allChip).toHaveAttribute('aria-pressed', 'true')
  for (const chip of [tollChip, otherChip, cashChip, shellChip, copecChip, missingChip]) {
    await expect(chip).toHaveAttribute('aria-pressed', 'false')
  }

  await tollChip.click()
  await expect(tollChip).toHaveAttribute('aria-pressed', 'true')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Peaje Angostura')

  await otherChip.click()
  await expect(otherChip).toHaveAttribute('aria-pressed', 'true')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Colación')

  await cashChip.click()
  await expect(cashChip).toHaveAttribute('aria-pressed', 'true')
  await expect(allChip).toHaveAttribute('aria-pressed', 'false')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Diésel')
  await expect(rows.first()).toContainText('Efectivo')

  await copecChip.click()
  await expect(copecChip).toHaveAttribute('aria-pressed', 'true')
  await expect(rows).toHaveCount(0)
  await expect(page.getByRole('status')).toHaveText(
    'No hay movimientos que coincidan con este filtro.',
  )

  await allChip.click()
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
    .getByRole('button', { name: 'Peajes', exact: true })
    .click()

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
        origin: 'Santiago',
        destination: 'Temuco',
        fuelLoads: [
          { id: 'carga-a', odometer: 120100, liters: 95, amount: 102600, paymentMethod: 'cash' },
        ],
      }),
      seedTrip({
        id: 'flete-b',
        date: '2026-12-05',
        origin: 'Valparaíso',
        destination: 'Santiago',
        fuelLoads: [
          { id: 'carga-b', odometer: 120200, liters: 40, amount: 43000, paymentMethod: 'copec' },
        ],
      }),
      seedTrip({
        id: 'flete-sin-ruta',
        date: '2026-12-01',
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
        category: 'other',
      }),
    ],
  )

  await page.goto('/gastos')
  const rows = mainRows(page)
  await expect(rows).toHaveCount(4)

  // 1: gasto del 12-12 en un flete sin ruta, sin Por revisar; icono de otros gastos.
  const colacion = rows.nth(0)
  await expect(colacion.getByRole('button')).toBeVisible()
  await expect(colacion.getByText('Colación San Fernando', { exact: true })).toBeVisible()
  await expect(colacion.getByText('12-12-2026', { exact: true })).toBeVisible()
  await expect(colacion.getByText('$9.500', { exact: true })).toBeVisible()
  await expect(colacion.locator('i.pi-receipt')).toBeVisible()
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

  // 3: peaje con fecha heredada del flete A y marca «Por revisar» en color de aviso.
  const peaje = rows.nth(2)
  await expect(peaje.getByRole('button')).toBeVisible()
  await expect(peaje.getByText('Peaje Angostura', { exact: true })).toBeVisible()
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
    fuelB.getByText('05-12-2026 · Valparaíso → Santiago · 40 L · Copec', { exact: true }),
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
    rows.nth(3).getByText('05-12 · Valparaíso → Santiago · 40 L · Copec', { exact: true }),
  ).toBeVisible()
})

test('una fila de combustible abre el flete asociado con teclado', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'flete-combustible',
      date: '2026-12-10',
      origin: 'Santiago',
      destination: 'Temuco',
      fuelLoads: [
        { id: 'carga-a', odometer: 120100, liters: 95, amount: 102600, paymentMethod: 'shell' },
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
