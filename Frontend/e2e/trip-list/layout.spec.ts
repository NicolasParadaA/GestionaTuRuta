import { expect, test } from '../fixtures'
import {
  boxOf,
  currentMonthDate,
  currentPeriodLower,
  expectMinTouchTarget,
  seedApiTripsWithExpenses,
  seedTrip,
} from '../support'

/**
 * T3/S1 — «Mis fletes» del rediseño: layout.
 *
 * Cubre el encabezado de escritorio con el período dinámico y la Papelera, la cabecera móvil
 * fija con volver, contador y Papelera, y la ausencia de las pestañas locales «Nuevo flete» /
 * «Ver mis fletes» y del CTA «Nuevo flete» del encabezado (S1).
 */

test('el encabezado de escritorio muestra el período dinámico y conserva la Papelera sin el CTA Nuevo flete', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 't1', date: currentMonthDate, origin: 'Maipú' }),
    seedTrip({ id: 't2', date: currentMonthDate, origin: 'Rengo' }),
  ])
  await page.goto('/fletes')

  await expect(page.getByRole('heading', { level: 1, name: 'Mis fletes' })).toBeVisible()
  await expect(
    page.getByRole('main').getByText(`2 fletes registrados en ${currentPeriodLower}.`, {
      exact: true,
    }),
  ).toBeVisible()

  await expect(
    page.getByRole('main').getByRole('link', { name: 'Nuevo flete', exact: true }),
  ).toHaveCount(0)
  await expect(page.getByRole('main').getByRole('navigation')).toHaveCount(0)
  const nav = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(nav.getByRole('link', { name: 'Nuevo flete', exact: true })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: 'Ver mis fletes', exact: true })).toHaveCount(0)

  const trash = page.getByRole('main').getByRole('link', { name: 'Papelera', exact: true })
  await expect(trash).toBeVisible()
  await expect(trash).toHaveAttribute('href', '/fletes/papelera')
  await expect(page.locator('footer')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Volver atrás' })).toBeHidden()
})

test('en móvil la cabecera fija, el volver y la Papelera cumplen 48 px sin pestañas locales ni CTA Nuevo flete', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 't1', date: '2026-06-14', origin: 'Maipú' }),
    seedTrip({ id: 't2', date: '2026-06-13', origin: 'Rengo' }),
  ])
  await page.goto('/fletes')

  await expect(page.getByRole('heading', { level: 1, name: 'Mis fletes' })).toBeVisible()
  await expect(page.getByText('2 registros', { exact: true })).toBeVisible()

  const back = page.getByRole('button', { name: 'Volver atrás' })
  await expect(back).toBeVisible()
  await expect(back).toHaveAttribute('type', 'button')
  await expectMinTouchTarget(back)

  const trash = page.getByRole('main').getByRole('link', { name: 'Papelera', exact: true })
  await expect(trash).toBeVisible()
  await expect(trash).toHaveAttribute('href', '/fletes/papelera')
  await expectMinTouchTarget(trash)

  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Nuevo flete', exact: true })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Ver mis fletes', exact: true })).toHaveCount(0)
  await expect(page.getByRole('main').getByRole('link', { name: 'Nuevo flete', exact: true })).toHaveCount(0)
  await expect(page.locator('footer')).toHaveCount(0)

  const header = page.getByRole('main').locator('header').first()
  const headerBox = await boxOf(header)
  expect(headerBox.y).toBeCloseTo(0, 0)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  const scrolledHeader = await boxOf(header)
  expect(scrolledHeader.y).toBeCloseTo(0, 0)

  await back.click()
  await expect(page).toHaveURL('/')
})
