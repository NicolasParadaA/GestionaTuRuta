import { expect, test, type APIRequestContext, type Page } from '../fixtures'
import {
  expectMinTouchTarget,
  mainRows,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
} from '../support'

/**
 * S22 — «Mis gastos»: paginación de «Movimientos registrados».
 *
 * Cubre el paginador de PrimeReact de a 6 filas en escritorio y 4 en móvil, el total filtrado y
 * el resumen completos aunque cambie la página, el reinicio a la página 1 al filtrar, el ajuste al
 * borrar el único movimiento de la última página, el retorno al inicio al paginar y el ajuste móvil
 * en 390 y 320 px.
 */

const pagerOf = (page: Page) =>
  page.getByRole('group', { name: 'Paginación de Movimientos registrados' })

const detailCount = (page: Page, countLabel: string) =>
  page
    .getByRole('region', { name: 'Detalle de gastos' })
    .getByText(countLabel, { exact: true })

/** Siembra gastos de diciembre: fechas 28→... y montos 1k→...; los primeros `tollCount` son Peajes. */
const seedMovements = async (
  page: Page,
  request: APIRequestContext,
  count: number,
  tollCount = count,
) => {
  const expenses = Array.from({ length: count }, (_, index) =>
    seedExpense({
      id: `movimiento-${index + 1}`,
      tripId: 'flete-pagina',
      date: `2026-12-${String(28 - index).padStart(2, '0')}`,
      concept: `Movimiento ${index + 1}`,
      amount: (index + 1) * 1000,
      category: index < tollCount ? 'toll' : 'food',
    }),
  )
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-pagina',
        date: '2026-12-01',
        deliveryDate: '2026-12-09',
      }),
    ],
    expenses,
  )
}

test('en escritorio muestra 6 movimientos por página sin superar el alto del resumen y conserva totales al filtrar', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 600 })
  await seedMovements(page, request, 10, 7)
  await page.goto('/gastos')

  const rows = mainRows(page)
  const pager = pagerOf(page)
  const detail = page.getByRole('region', { name: 'Detalle de gastos' })
  const summary = page.getByRole('complementary', { name: 'Resumen mensual' })
  const balance = page.getByRole('complementary', { name: 'Saldo del mes' })

  await expect(rows).toHaveCount(6)
  await expect(pager).toBeVisible()
  await expect(pager).toHaveClass(/p-paginator/)
  await expect(detailCount(page, '10 registros')).toBeVisible()
  await expect(rows.nth(0).getByText('28-12-2026', { exact: true })).toBeVisible()
  await expect(rows.nth(5).getByText('23-12-2026', { exact: true })).toBeVisible()
  await expect(summary.getByText('$55.000', { exact: true }).first()).toBeVisible()
  const detailBox = await detail.boundingBox()
  const balanceBox = await balance.boundingBox()
  expect(detailBox, 'detalle visible').not.toBeNull()
  expect(balanceBox, 'saldo visible').not.toBeNull()
  if (detailBox !== null && balanceBox !== null) {
    expect(detailBox.y + detailBox.height).toBeLessThanOrEqual(
      balanceBox.y + balanceBox.height + 8,
    )
  }
  const summaryBefore = await summary.textContent()
  const balanceBefore = await balance.textContent()

  // Al cambiar de página la pantalla vuelve al inicio y el total y el resumen no cambian.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  await pager.getByRole('button', { name: 'Página siguiente' }).click()
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await expect(rows).toHaveCount(4)
  await expect(
    pager.getByRole('button', { name: 'Página 2', exact: true }),
  ).toHaveAttribute('aria-current', 'true')
  await expect(rows.nth(0).getByText('22-12-2026', { exact: true })).toBeVisible()
  await expect(rows.nth(3).getByText('19-12-2026', { exact: true })).toBeVisible()
  await expect(detailCount(page, '10 registros')).toBeVisible()
  expect(await summary.textContent()).toBe(summaryBefore)
  expect(await balance.textContent()).toBe(balanceBefore)

  // Un filtro desde la página 2 vuelve a la página 1 y deja 7 coincidencias: 6 y luego 1.
  const filters = page.getByRole('group', { name: 'Filtrar gastos' })
  await filters.getByLabel('Categoría', { exact: true }).fill('Peajes')
  await expect(rows).toHaveCount(6)
  await expect(
    pager.getByRole('button', { name: 'Página 1', exact: true }),
  ).toHaveAttribute('aria-current', 'true')
  await expect(detailCount(page, '7 registros')).toBeVisible()
  const filteredSummary = page.getByRole('complementary', {
    name: 'Resumen de gastos filtrados',
  })
  await expect(filteredSummary.getByText('$28.000', { exact: true }).first()).toBeVisible()
  const filteredSummaryBefore = await filteredSummary.textContent()

  await pager.getByRole('button', { name: 'Página siguiente' }).click()
  await expect(rows).toHaveCount(1)
  await expect(rows.nth(0).getByText('22-12-2026', { exact: true })).toBeVisible()
  await expect(detailCount(page, '7 registros')).toBeVisible()
  expect(await filteredSummary.textContent()).toBe(filteredSummaryBefore)

  // Cuando el filtro deja 3 resultados, el paginador desaparece.
  await filters.getByLabel('Categoría', { exact: true }).fill('Alimentación')
  await expect(rows).toHaveCount(3)
  await expect(pager).toHaveCount(0)
  await expect(detailCount(page, '3 registros')).toBeVisible()
})

test('en 390 y 320 px el paginador no desborda y mantiene controles de 48 px operables', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedMovements(page, request, 9, 6)
  await page.goto('/gastos')

  const rows = mainRows(page)
  const pager = pagerOf(page)
  await expect(rows).toHaveCount(4)
  await expect(pager).toBeVisible()

  const expectFits = async (width: number) => {
    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      innerWidth: window.innerWidth,
    }))
    expect(metrics.innerWidth).toBe(width)
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth)
    const box = await pager.boundingBox()
    expect(box, 'el paginador tiene caja visible').not.toBeNull()
    if (box === null) return
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
  }

  const controlNames = [
    'Primera página',
    'Página anterior',
    'Página 1',
    'Página siguiente',
    'Última página',
  ]

  await expectFits(390)
  for (const name of controlNames) {
    await expectMinTouchTarget(pager.getByRole('button', { name, exact: true }))
  }
  await pager.getByRole('button', { name: 'Página siguiente' }).click()
  await expect(
    pager.getByRole('button', { name: 'Página 2', exact: true }),
  ).toHaveAttribute('aria-current', 'true')
  await expect(rows).toHaveCount(4)

  await page.setViewportSize({ width: 320, height: 844 })
  await expectFits(320)
  for (const button of await pager.getByRole('button').all()) {
    await expectMinTouchTarget(button)
  }
  await pager.getByRole('button', { name: 'Página 3', exact: true }).click()
  await expect(
    pager.getByRole('button', { name: 'Página 3', exact: true }),
  ).toHaveAttribute('aria-current', 'true')
  await expect(rows).toHaveCount(1)
  await expect(rows.nth(0).getByText('20-12', { exact: true })).toBeVisible()
})

test('al eliminar el único movimiento de la última página se ajusta a la última página válida', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedMovements(page, request, 13, 12)
  await page.goto('/gastos')

  const rows = mainRows(page)
  const pager = pagerOf(page)
  await expect(rows).toHaveCount(6)
  await pager.getByRole('button', { name: 'Última página' }).click()
  await expect(
    pager.getByRole('button', { name: 'Página 3', exact: true }),
  ).toHaveAttribute('aria-current', 'true')
  await expect(rows).toHaveCount(1)
  await expect(rows.nth(0).getByText('16-12-2026', { exact: true })).toBeVisible()

  await rows.nth(0).getByRole('button').click()
  const dialog = page.getByRole('dialog', { name: 'Editar gasto' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Eliminar gasto' }).click()
  await expect(dialog).toBeHidden()
  const confirmation = page.getByRole('dialog', { name: '¿Eliminar gasto «Alimentación»?' })
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Sí, eliminar gasto' }).click()
  await expect(confirmation).toBeHidden()

  await expect(detailCount(page, '12 registros')).toBeVisible()
  await expect(rows).toHaveCount(6)
  await expect(
    pager.getByRole('button', { name: 'Página 2', exact: true }),
  ).toHaveAttribute('aria-current', 'true')
  await expect(rows.nth(0).getByText('22-12-2026', { exact: true })).toBeVisible()
  await expect(rows.nth(5).getByText('17-12-2026', { exact: true })).toBeVisible()
  const summary = page.getByRole('complementary', { name: 'Resumen mensual' })
  await expect(summary.getByText('$78.000', { exact: true }).first()).toBeVisible()
})
