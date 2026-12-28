import { expect, test, type Page } from '../fixtures'
import {
  boxOf,
  installClock,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
  selectTripTab,
} from '../support'

/**
 * T15 — Editor de flete con cuatro pestañas (S14).
 *
 * Cubre las etiquetas exactas, la matriz 2x2 móvil y la fila de cuatro columnas en escritorio,
 * los objetivos táctiles de 48 px, el estado activo accesible, la navegación por teclado y ARIA,
 * la conservación de valores entre pestañas, los flujos de crear y editar, y el cambio a la
 * pestaña responsable cuando la validación falla.
 */

const main = (page: Page) => page.getByRole('main')
const tabLabels = [
  'Datos del flete',
  'Combustible y odómetro',
  'Gastos del flete',
  'Abonos del flete',
] as const

test('en móvil las cuatro pestañas forman una matriz 2x2 con objetivos de 48 px y un solo panel visible', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  const tablist = main(page).getByRole('tablist', { name: 'Secciones del flete' })
  await expect(tablist).toBeVisible()
  const tabs = tablist.getByRole('tab')
  await expect(tabs).toHaveCount(4)
  await expect(tablist.getByRole('tab')).toHaveText([...tabLabels])

  const boxes = []
  for (const label of tabLabels) {
    const tab = tablist.getByRole('tab', { name: label, exact: true })
    const box = await boxOf(tab)
    expect(box.height, `alto de ${label}`).toBeGreaterThanOrEqual(48)
    boxes.push(box)

    const panelId = await tab.getAttribute('aria-controls')
    expect(panelId).toBeTruthy()
    const panel = page.locator(`#${panelId ?? ''}`)
    await expect(panel).toHaveAttribute('role', 'tabpanel')
    await expect(panel).toHaveAttribute('aria-labelledby', (await tab.getAttribute('id')) ?? '')
  }

  // Dos columnas por dos filas: las dos primeras comparten fila y las dos siguientes, otra.
  expect(Math.abs(boxes[0]!.y - boxes[1]!.y)).toBeLessThan(4)
  expect(Math.abs(boxes[2]!.y - boxes[3]!.y)).toBeLessThan(4)
  expect(boxes[2]!.y).toBeGreaterThan(boxes[0]!.y)
  expect(boxes[1]!.x).toBeGreaterThan(boxes[0]!.x)
  expect(boxes[3]!.x).toBeGreaterThan(boxes[2]!.x)

  const panels = main(page).getByRole('tabpanel', { includeHidden: true })
  await expect(panels).toHaveCount(4)
  await expect(main(page).locator('[role="tabpanel"]:visible')).toHaveCount(1)

  const dataTab = tablist.getByRole('tab', { name: 'Datos del flete', exact: true })
  await expect(dataTab).toHaveAttribute('aria-selected', 'true')
  await expect(dataTab).toHaveClass(/bg-blue-600/)
  await expect(main(page).getByRole('heading', { level: 2, name: 'Combustible y odómetro' })).toHaveCount(0)

  await selectTripTab(page, 'Combustible y odómetro')
  const fuelTab = tablist.getByRole('tab', { name: 'Combustible y odómetro', exact: true })
  await expect(fuelTab).toHaveAttribute('aria-selected', 'true')
  await expect(fuelTab).toHaveClass(/bg-blue-600/)
  await expect(dataTab).toHaveAttribute('aria-selected', 'false')
  await expect(dataTab).not.toHaveClass(/bg-blue-600/)
  await expect(main(page).locator('[role="tabpanel"]:visible')).toHaveCount(1)
  await expect(
    main(page).getByRole('tabpanel', { name: 'Combustible y odómetro', exact: true }),
  ).toBeVisible()
})

test('las pestañas usan roving tabindex y se navegan con flechas, Home y End', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  const tablist = main(page).getByRole('tablist', { name: 'Secciones del flete' })
  const dataTab = tablist.getByRole('tab', { name: 'Datos del flete', exact: true })
  const fuelTab = tablist.getByRole('tab', { name: 'Combustible y odómetro', exact: true })
  const advancesTab = tablist.getByRole('tab', { name: 'Abonos del flete', exact: true })

  await expect(dataTab).toHaveAttribute('tabindex', '0')
  await expect(fuelTab).toHaveAttribute('tabindex', '-1')
  await expect(dataTab).toHaveClass(/focus-visible:ring-2/)

  await dataTab.focus()
  await page.keyboard.press('ArrowRight')
  await expect(fuelTab).toBeFocused()
  await expect(fuelTab).toHaveAttribute('aria-selected', 'true')
  await expect(fuelTab).toHaveAttribute('tabindex', '0')
  await expect(dataTab).toHaveAttribute('tabindex', '-1')

  await page.keyboard.press('End')
  await expect(advancesTab).toBeFocused()
  await expect(advancesTab).toHaveAttribute('aria-selected', 'true')

  await page.keyboard.press('Home')
  await expect(dataTab).toBeFocused()
  await expect(dataTab).toHaveAttribute('aria-selected', 'true')

  await page.keyboard.press('ArrowLeft')
  await expect(advancesTab).toBeFocused()
  await expect(advancesTab).toHaveAttribute('aria-selected', 'true')
})

test('cambiar de pestaña en un alta conserva los valores escritos en todas las secciones', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-15')
  await page.getByLabel('N.º de guía', { exact: true }).fill('4825')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Observaciones', { exact: true }).fill('Descarga en patio')

  await selectTripTab(page, 'Combustible y odómetro')
  await page.getByLabel('Odómetro inicial (km)', { exact: true }).fill('120000')
  const load = page.getByRole('group', { name: 'Carga 1', exact: true })
  await load.getByLabel('Odómetro carga (km)', { exact: true }).fill('120100')
  await load.getByLabel('Litros', { exact: true }).fill('80')
  await load.getByLabel('Monto de combustible (CLP)', { exact: true }).fill('95000')

  await selectTripTab(page, 'Gastos del flete')
  const expense = page.getByRole('group', { name: 'Gasto 1', exact: true })
  await expense.getByLabel('Concepto del gasto', { exact: true }).fill('Peaje')
  await expense.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')

  await selectTripTab(page, 'Abonos del flete')
  const advance = page.getByRole('group', { name: 'Abono 1', exact: true })
  await advance.getByLabel('Concepto del abono', { exact: true }).fill('Abono')
  await advance.getByLabel('Monto recibido (CLP)', { exact: true }).fill('150000')

  await selectTripTab(page, 'Datos del flete')
  await expect(page.getByLabel('N.º de guía', { exact: true })).toHaveValue('4825')
  await expect(page.getByLabel('Origen', { exact: true })).toHaveValue('Maipú')
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue('Descarga en patio')

  await selectTripTab(page, 'Combustible y odómetro')
  await expect(page.getByLabel('Odómetro inicial (km)', { exact: true })).toHaveValue('120000')
  await expect(load.getByLabel('Odómetro carga (km)', { exact: true })).toHaveValue('120100')
  await expect(load.getByLabel('Litros', { exact: true })).toHaveValue('80')
  await expect(load.getByLabel('Monto de combustible (CLP)', { exact: true })).toHaveValue('95000')

  await selectTripTab(page, 'Gastos del flete')
  await expect(expense.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Peaje')
  await expect(expense.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4000')

  await selectTripTab(page, 'Abonos del flete')
  await expect(advance.getByLabel('Concepto del abono', { exact: true })).toHaveValue('Abono')
  await expect(advance.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('150000')

  await main(page).getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL('/fletes')

  const listed = await request.get('/trips')
  expect(listed.status()).toBe(200)
  const trips = (await listed.json()) as readonly {
    guide: string
    origin: string
    notes: string
    startOdometer: number | null
    fuelLoads: readonly { liters: number | null }[]
    advances: readonly { concept: string; amount: number | null }[]
  }[]
  expect(trips).toHaveLength(1)
  expect(trips[0]?.guide).toBe('4825')
  expect(trips[0]?.origin).toBe('Maipú')
  expect(trips[0]?.notes).toBe('Descarga en patio')
  expect(trips[0]?.startOdometer).toBe(120000)
  expect(trips[0]?.fuelLoads[0]?.liters).toBe(80)
  expect(trips[0]?.advances[0]).toMatchObject({ concept: 'Abono', amount: 150000 })
})

test('en escritorio la edición muestra las cuatro pestañas en una fila y cada panel conserva sus datos', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const tripId = 'flete-pestanas'
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: tripId,
        date: '2026-12-15',
        deliveryDate: '2026-12-15',
        guide: '4825',
        origin: 'Maipú',
        destination: 'Rancagua',
        fuelLoads: [
          { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000, paymentMethod: 'cash' },
        ],
        advances: [{ id: 'abono-1', date: '', concept: 'Abono', amount: 150000 }],
      }),
    ],
    [
      seedExpense({
        id: 'gasto-1',
        tripId,
        date: '',
        concept: 'Peaje',
        amount: 18400,
        category: 'toll',
        needsReview: false,
      }),
    ],
  )
  await page.goto(`/fletes/${tripId}/editar`)

  const tablist = main(page).getByRole('tablist', { name: 'Secciones del flete' })
  const boxes = []
  for (const label of tabLabels) {
    const tab = tablist.getByRole('tab', { name: label, exact: true })
    const box = await boxOf(tab)
    expect(box.height, `alto de ${label} en escritorio`).toBeGreaterThanOrEqual(48)
    boxes.push(box)
  }
  for (let index = 1; index < boxes.length; index += 1) {
    expect(boxes[index]!.x).toBeGreaterThan(boxes[index - 1]!.x)
    expect(Math.abs(boxes[index]!.y - boxes[index - 1]!.y)).toBeLessThan(4)
  }

  await expect(main(page).getByLabel('N.º de guía', { exact: true })).toHaveValue('4825')
  await selectTripTab(page, 'Combustible y odómetro')
  await expect(
    page.getByRole('group', { name: 'Carga 1', exact: true }).getByLabel('Litros', { exact: true }),
  ).toHaveValue('80,00')
  await selectTripTab(page, 'Gastos del flete')
  await expect(
    page
      .getByRole('group', { name: 'Gasto 1', exact: true })
      .getByLabel('Concepto del gasto', { exact: true }),
  ).toHaveValue('Peaje')
  await selectTripTab(page, 'Abonos del flete')
  await expect(
    page
      .getByRole('group', { name: 'Abono 1', exact: true })
      .getByLabel('Concepto del abono', { exact: true }),
  ).toHaveValue('Abono')
})

test('un error de validación en una pestaña oculta cambia a la pestaña responsable y enfoca el campo', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-15')
  await selectTripTab(page, 'Combustible y odómetro')
  const input = page
    .getByRole('group', { name: 'Carga 1', exact: true })
    .getByLabel('Litros', { exact: true })
  await input.fill('abc')
  await expect(
    page.getByText('Escribe los litros como un número, por ejemplo 325,25.', { exact: true }),
  ).toBeVisible()

  await selectTripTab(page, 'Gastos del flete')
  await main(page).getByRole('button', { name: 'Guardar avance', exact: true }).click()

  await expect(
    main(page).getByRole('tab', { name: 'Combustible y odómetro', exact: true }),
  ).toHaveAttribute('aria-selected', 'true')
  await expect(input).toBeVisible()
  await expect(input).toBeFocused()
  await expect(
    page.getByText('Revisa los litros de las cargas: deben ser números no negativos.', {
      exact: true,
    }),
  ).toBeVisible()
  await expect(page).toHaveURL('/fletes/nuevo')
})
