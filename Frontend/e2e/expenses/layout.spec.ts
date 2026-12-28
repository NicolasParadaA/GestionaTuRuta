import { expect, test } from '../fixtures'
import { boxOf, seedApiTripsWithExpenses, seedExpense, seedTrip } from '../support'

/**
 * «Mis gastos» — layout y cabeceras responsive.
 *
 * Cubre la cabecera fija, el botón volver, los chips y la acción fija de 48 px en móvil, y en
 * escritorio el período dinámico, la acción principal de 48 px y las columnas resumen/detalle.
 */

test('en móvil la cabecera fija, volver, chips y acción fija cumplen 48 px y navegan', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const manyExpenses = Array.from({ length: 10 }, (_, index) =>
    seedExpense({
      id: `gasto-${index}`,
      date: `2026-12-${String(index + 1).padStart(2, '0')}`,
      concept: `Gasto ${index + 1}`,
      amount: 1000 + index,
      category: 'other',
    }),
  )
  await seedApiTripsWithExpenses(
    page,
    request,
    [seedTrip({ id: 'flete', date: '2026-12-01' })],
    manyExpenses,
  )
  await page.goto('/gastos')

  await expect(page.getByRole('heading', { level: 1, name: 'Mis gastos' })).toBeVisible()
  await expect(page.getByText('10 registros', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Diciembre 2026', { exact: true })).toBeVisible()

  const back = page.getByRole('button', { name: 'Volver atrás' })
  await expect(back).toBeVisible()
  await expect(back).toHaveAttribute('type', 'button')
  const backBox = await boxOf(back)
  expect(backBox.width).toBeGreaterThanOrEqual(48)
  expect(backBox.height).toBeGreaterThanOrEqual(48)

  const fixedAction = page.getByRole('button', { name: 'Anotar gasto en flete' })
  await expect(fixedAction).toBeVisible()
  const actionBox = await boxOf(fixedAction)
  expect(actionBox.height).toBeGreaterThanOrEqual(48)
  expect(actionBox.width).toBeGreaterThan(300)
  expect(actionBox.y + actionBox.height).toBeGreaterThan(844 - 60)

  // La cabecera queda fija al hacer scroll.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  const backAfterScroll = await boxOf(back)
  expect(backAfterScroll.y).toBeGreaterThanOrEqual(0)
  expect(backAfterScroll.y).toBeLessThan(100)

  // La acción fija abre el modal de alta.
  await fixedAction.click()
  await expect(page.getByRole('dialog', { name: 'Anotar gasto en flete' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()

  // Volver navega al inicio.
  await back.click()
  await expect(page).toHaveURL('/')
})

test('en escritorio la cabecera muestra el período dinámico y la acción principal', async ({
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
    ],
    [
      seedExpense({
        id: 'gasto-colacion',
        tripId: 'flete-a',
        date: '2026-12-12',
        concept: 'Colación San Fernando',
        amount: 9500,
        category: 'other',
      }),
    ],
  )
  await page.goto('/gastos')

  await expect(page.getByRole('heading', { level: 1, name: 'Mis gastos' })).toBeVisible()
  await expect(
    page.getByText(
      'Resumen de combustible, peajes y otros gastos asociados a tus fletes de diciembre de 2026.',
      { exact: true },
    ),
  ).toBeVisible()

  const action = page.getByRole('button', { name: 'Anotar gasto en flete' })
  await expect(action).toBeVisible()
  const actionBox = await boxOf(action)
  expect(actionBox.height).toBeGreaterThanOrEqual(48)
  await expect(page.getByRole('button', { name: 'Volver atrás' })).toBeHidden()
  await expect(page.locator('footer')).toBeHidden()

  // En escritorio el resumen va a la izquierda y la lista a la derecha.
  const summary = page.getByRole('complementary', { name: 'Resumen mensual' })
  const detail = page.getByRole('region', { name: 'Detalle de gastos' })
  const summaryBox = await boxOf(summary)
  const detailBox = await boxOf(detail)
  expect(detailBox.x).toBeGreaterThan(summaryBox.x)
  expect(Math.abs(detailBox.y - summaryBox.y)).toBeLessThan(40)

  await action.click()
  await expect(page.getByRole('dialog', { name: 'Anotar gasto en flete' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
})

test('los filtros de Mis gastos miden 48 px en móvil y se alinean en una fila en escritorio', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [seedTrip({ id: 'flete', date: '2026-12-10', deliveryDate: '2026-12-10' })],
    [
      seedExpense({
        id: 'gasto',
        tripId: 'flete',
        date: '2026-12-10',
        concept: 'Peaje',
        amount: 4000,
        category: 'toll',
      }),
    ],
  )
  await page.goto('/gastos')

  const filters = page.getByRole('group', { name: 'Filtrar gastos' })
  const controls = [
    filters.getByLabel('Desde', { exact: true }),
    filters.getByLabel('Hasta', { exact: true }),
    filters.getByLabel('Categoría o concepto', { exact: true }),
    filters.getByLabel('Método de pago', { exact: true }),
    filters.getByRole('button', { name: 'Limpiar filtros', exact: true }),
  ]
  for (const control of controls) {
    await expect(control).toBeVisible()
    const box = await boxOf(control)
    expect(box.height).toBeGreaterThanOrEqual(48)
  }

  await page.setViewportSize({ width: 1440, height: 900 })
  const boxes = await Promise.all(controls.slice(0, 4).map((control) => boxOf(control)))
  const firstY = boxes[0]?.y ?? 0
  for (const box of boxes) {
    expect(Math.abs(box.y - firstY)).toBeLessThan(8)
  }
})
