import { expect, test } from './fixtures'
import { boxOf } from './support'

/**
 * Layout responsive del rediseño (S1): en escritorio la navegación vive en la barra superior con
 * los destinos generales (sin «Nuevo flete», conservando «Ver mis fletes»), y el editor del
 * flete usa un slider horizontal por pasos con un solo panel visible. En móvil no hay barra
 * global fija ni navegación local de fletes: cada pantalla usa su encabezado y el editor conserva
 * una columna.
 */

const destinations = [
  'Menú inicio',
  'Ver mis fletes',
  'Ver mis gastos',
  'Créditos',
  'Utilidad',
] as const

test('en escritorio la navegación vive en la barra superior y el editor muestra pasos', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')

  const banner = page.getByRole('banner')
  await expect(banner).toBeVisible()
  const topBar = await boxOf(banner)
  expect(topBar.x).toBeCloseTo(0, 0)
  expect(topBar.y).toBeCloseTo(0, 0)
  expect(topBar.width).toBeCloseTo(1440, 0)
  expect(topBar.height).toBeCloseTo(64, 0)

  const brand = page.getByRole('banner').getByRole('link', { name: 'GestionaTuRuta' })
  await expect(brand).toBeVisible()
  await expect(page.getByRole('banner')).not.toContainText('Sin patente')
  await expect(
    page.getByRole('banner').getByRole('button', { name: 'Cerrar sesión' }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Cerrar sesión', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Para retomar' })).toHaveCount(0)

  const nav = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(nav).toBeVisible()
  await expect(nav.getByRole('link')).toHaveCount(destinations.length)

  for (const label of destinations) {
    await expect(nav.getByRole('link', { name: label })).toBeVisible()
  }
  await expect(nav.getByRole('link', { name: 'Nuevo flete', exact: true })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: 'Ver mis fletes', exact: true })).toBeVisible()

  const navBox = await boxOf(nav)
  expect(navBox.y).toBeGreaterThanOrEqual(0)
  expect(navBox.y + navBox.height).toBeLessThanOrEqual(64)

  await nav.getByRole('link', { name: 'Ver mis gastos' }).click()
  await expect(page).toHaveURL('/gastos')
  await expect(page.getByRole('button', { name: 'Cerrar sesión' })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: 'Ver mis gastos' })).toHaveAttribute(
    'aria-current',
    'page',
  )

  // «Nuevo flete» se abre desde la tarjeta de acción de Inicio.
  await nav.getByRole('link', { name: 'Menú inicio' }).click()
  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete', exact: true }).click()
  await expect(page).toHaveURL('/fletes/nuevo')

  const steps = page.getByRole('group', { name: 'Secciones del flete' })
  await expect(steps).toBeVisible()
  await expect(steps.getByRole('button')).toHaveCount(4)
  await expect(page.getByRole('heading', { level: 2, name: 'Datos del flete' })).toBeVisible()
  await expect(page.locator('[id^="trip-editor-panel-"]:visible')).toHaveCount(1)
})

test('en móvil no hay navegación global ni local de fletes y el editor conserva una columna', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes/nuevo')

  await expect(page.getByRole('banner')).toBeHidden()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Nuevo flete', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Ver mis fletes', exact: true })).toHaveCount(0)

  const data = await boxOf(page.getByRole('heading', { level: 2, name: 'Datos del flete' }))
  const stepsBox = await boxOf(page.getByRole('group', { name: 'Secciones del flete' }))
  expect(data.y).toBeGreaterThan(stepsBox.y)
  await expect(page.locator('[id^="trip-editor-panel-"]:visible')).toHaveCount(1)
})
