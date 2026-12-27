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
 * T3 — «Mis fletes» del rediseño Penpot/Stitch: layout.
 *
 * Cubre el encabezado de escritorio con el período dinámico y la acción principal, y la cabecera
 * móvil fija con volver, pestañas y acción «Nuevo flete» de 48 px.
 */

test('el encabezado de escritorio muestra el período dinámico y la acción principal', async ({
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

  const newTrip = page.getByRole('main').getByRole('link', { name: 'Nuevo flete', exact: true })
  await expect(newTrip).toBeVisible()
  await expect(newTrip).toHaveAttribute('href', '/fletes/nuevo')
  await expect(newTrip.locator('i.pi-plus')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Volver atrás' })).toBeHidden()
})

test('en móvil las pestañas mantienen tamaño y posición al alternar entre Mis fletes y Nuevo flete', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 't1', date: '2026-06-14', origin: 'Maipú' }),
  ])
  await page.goto('/fletes')

  const tabsInList = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(tabsInList).toBeVisible()
  const listBox = await boxOf(tabsInList)
  const listNewTab = await boxOf(tabsInList.getByRole('link', { name: 'Nuevo flete', exact: true }))
  const listListTab = await boxOf(
    tabsInList.getByRole('link', { name: 'Ver mis fletes', exact: true }),
  )

  await tabsInList.getByRole('link', { name: 'Nuevo flete', exact: true }).click()
  await expect(page).toHaveURL('/fletes/nuevo')
  await expect(page.getByRole('heading', { level: 1, name: 'Nuevo flete' })).toBeVisible()
  const tabsInForm = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(tabsInForm).toBeVisible()
  const formBox = await boxOf(tabsInForm)
  const formNewTab = await boxOf(tabsInForm.getByRole('link', { name: 'Nuevo flete', exact: true }))
  const formListTab = await boxOf(
    tabsInForm.getByRole('link', { name: 'Ver mis fletes', exact: true }),
  )

  expect(Math.abs(formBox.y - listBox.y)).toBeLessThanOrEqual(1)
  expect(Math.abs(formBox.width - listBox.width)).toBeLessThanOrEqual(1)
  expect(Math.abs(formBox.height - listBox.height)).toBeLessThanOrEqual(1)
  expect(Math.abs(formNewTab.height - listNewTab.height)).toBeLessThanOrEqual(1)
  expect(Math.abs(formListTab.height - listListTab.height)).toBeLessThanOrEqual(1)
})

test('en móvil la cabecera fija, el volver, las pestañas y «Nuevo flete» cumplen 48 px', async ({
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

  const tabs = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(tabs).toBeVisible()
  const newTab = tabs.getByRole('link', { name: 'Nuevo flete', exact: true })
  const listTab = tabs.getByRole('link', { name: 'Ver mis fletes', exact: true })
  await expect(listTab).toHaveAttribute('aria-current', 'page')
  await expect(listTab).toHaveClass(/bg-blue-600/)
  expect(await newTab.getAttribute('aria-current')).toBeNull()
  for (const tab of [newTab, listTab]) {
    const tabBox = await boxOf(tab)
    expect(tabBox.height).toBeGreaterThanOrEqual(48)
  }

  const fixedNew = page
    .getByRole('link', { name: 'Nuevo flete', exact: true })
    .filter({ has: page.locator('i.pi-plus') })
  await expect(fixedNew).toBeVisible()
  await expect(fixedNew).toHaveAttribute('href', '/fletes/nuevo')
  const fixedBox = await boxOf(fixedNew)
  expect(fixedBox.height).toBeGreaterThanOrEqual(48)
  expect(fixedBox.width).toBeGreaterThan(300)
  expect(fixedBox.y + fixedBox.height).toBeGreaterThan(844 - 40)

  await back.click()
  await expect(page).toHaveURL('/')

  await page.goto('/fletes')
  const tabsAgain = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(tabsAgain.getByRole('link', { name: 'Ver mis fletes', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await tabsAgain.getByRole('link', { name: 'Nuevo flete', exact: true }).click()
  await expect(page).toHaveURL('/fletes/nuevo')
})
