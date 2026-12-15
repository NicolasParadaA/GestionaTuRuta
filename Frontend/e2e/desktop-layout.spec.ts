import { expect, test, type Locator } from '@playwright/test'

/**
 * S12 — Versión de escritorio desde el artboard `design/trucker-notebook/07-material-desktop.html`.
 *
 * A partir de `lg` (1024 px) la navegación deja de ser una barra inferior y pasa a un rail
 * lateral de 96 px con los cuatro destinos; el editor del flete reparte sus bloques en dos
 * columnas. En móvil todo conserva su disposición: barra inferior y editor de una sola columna.
 *
 * Las cajas se comparan en píxeles porque lo que se afirma es la disposición, no el texto: un
 * rail pegado al borde izquierdo, una barra fija al borde inferior y dos columnas alineadas en
 * la misma fila.
 */

const destinations = ['Inicio', 'Nuevo flete', 'Mis fletes', 'Gastos'] as const

/** La caja visible de un elemento, con el fallo explícito si no se pudo medir. */
async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  expect(box, 'el elemento tiene una caja visible').not.toBeNull()
  if (box === null) throw new Error('sin caja visible')
  return box
}

test('en escritorio la navegación es un rail lateral y el editor se ve en dos columnas', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')

  const nav = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(nav).toBeVisible()
  await expect(nav.getByRole('link')).toHaveCount(destinations.length)

  for (const label of destinations) {
    await expect(nav.getByRole('link', { name: label })).toBeVisible()
  }

  const rail = await boxOf(nav)
  expect(rail.x).toBeCloseTo(0, 0)
  expect(rail.y).toBeCloseTo(0, 0)
  expect(rail.width).toBeCloseTo(96, 0)

  await nav.getByRole('link', { name: 'Gastos' }).click()
  await expect(page).toHaveURL('/gastos')
  await expect(nav.getByRole('link', { name: 'Gastos' })).toHaveAttribute(
    'aria-current',
    'page',
  )

  await nav.getByRole('link', { name: 'Nuevo flete' }).click()
  await expect(page).toHaveURL('/fletes/nuevo')

  const data = await boxOf(page.getByRole('heading', { level: 2, name: 'Datos del flete' }))
  const fuel = await boxOf(page.getByRole('heading', { level: 2, name: 'Combustible' }))
  expect(fuel.x).toBeGreaterThan(data.x)
  expect(Math.abs(fuel.y - data.y)).toBeLessThan(2)
})

test('en móvil la navegación sigue abajo y el editor conserva una columna', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes/nuevo')

  const nav = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(nav).toBeVisible()

  const bottomNav = await boxOf(nav)
  expect(bottomNav.x).toBeGreaterThanOrEqual(0)
  expect(bottomNav.width).toBeLessThanOrEqual(390)
  expect(bottomNav.y).toBeGreaterThan(600)
  expect(bottomNav.y + bottomNav.height).toBeCloseTo(844, 0)

  const data = await boxOf(page.getByRole('heading', { level: 2, name: 'Datos del flete' }))
  const fuel = await boxOf(page.getByRole('heading', { level: 2, name: 'Combustible' }))
  expect(fuel.y).toBeGreaterThan(data.y)
  expect(fuel.x).toBeCloseTo(data.x, 0)
})
