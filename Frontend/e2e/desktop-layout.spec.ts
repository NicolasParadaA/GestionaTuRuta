import { expect, test } from './fixtures'
import { boxOf } from './support'

/**
 * Layout responsive del rediseño: en escritorio la navegación vive en la barra superior de 64 px
 * con los cinco destinos, y el editor del flete usa cuatro pestañas con un solo panel visible.
 * En móvil no hay barra global fija: cada pantalla usa su encabezado y el editor conserva una
 * sola columna.
 */

const destinations = [
  'Menú inicio',
  'Nuevo flete',
  'Ver mis fletes',
  'Ver mis gastos',
  'Utilidad',
] as const


test('en escritorio la navegación vive en la barra superior y el editor muestra pestañas', async ({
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

  await nav.getByRole('link', { name: 'Nuevo flete' }).click()
  await expect(page).toHaveURL('/fletes/nuevo')

  const tablist = page.getByRole('tablist', { name: 'Secciones del flete' })
  await expect(tablist).toBeVisible()
  await expect(tablist.getByRole('tab')).toHaveCount(4)
  await expect(page.getByRole('heading', { level: 2, name: 'Datos del flete' })).toBeVisible()
  await expect(page.locator('[role="tabpanel"]:visible')).toHaveCount(1)
})

test('en móvil no hay navegación global fija y el editor conserva una columna', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes/nuevo')

  await expect(page.getByRole('banner')).toBeHidden()

  // Las pestañas locales del formulario reemplazan a la navegación global de escritorio.
  const tabs = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(tabs).toBeVisible()
  await expect(tabs.getByRole('link')).toHaveCount(2)

  const data = await boxOf(page.getByRole('heading', { level: 2, name: 'Datos del flete' }))
  const tabsBox = await boxOf(page.getByRole('tablist', { name: 'Secciones del flete' }))
  expect(data.y).toBeGreaterThan(tabsBox.y)
  await expect(page.locator('[role="tabpanel"]:visible')).toHaveCount(1)
})
