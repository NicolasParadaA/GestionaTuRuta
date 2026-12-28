import { expect, test, type Page } from '../fixtures'
import {
  boxOf,
  expectMinTouchTarget,
  installClock,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
  selectTripTab,
} from '../support'

/**
 * T15 — Editor de flete con cuatro pestañas: layout y responsive (S14).
 *
 * Cubre la cabecera fija móvil con volver, badge y pestañas locales; la acción fija
 * «Guardar avance» de 48 px; las cuatro pestañas en matriz 2x2 móvil y una fila de cuatro
 * columnas en escritorio; un solo panel visible a la vez y las acciones persistentes.
 */

const main = (page: Page) => page.getByRole('main')
const tripTabs = [
  'Datos del flete',
  'Combustible y odómetro',
  'Gastos del flete',
  'Abonos del flete',
] as const

test('en móvil la cabecera fija, el volver, las pestañas locales y Guardar avance fijo cumplen 48 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nuevo flete')
  await expect(main(page).getByText('En borrador', { exact: true })).toBeVisible()
  await expect(
    main(page).getByText('Escribe lo que tengas a mano. El resto puede esperar.', {
      exact: true,
    }),
  ).toHaveCount(0)

  const back = main(page).getByRole('button', { name: 'Volver atrás' })
  await expect(back).toBeVisible()
  await expect(back).toHaveAttribute('type', 'button')
  await expectMinTouchTarget(back)

  const tabs = main(page).getByRole('navigation', { name: 'Navegación principal' })
  await expect(tabs).toBeVisible()
  const newTab = tabs.getByRole('link', { name: 'Nuevo flete', exact: true })
  const listTab = tabs.getByRole('link', { name: 'Ver mis fletes', exact: true })
  await expect(newTab).toHaveAttribute('aria-current', 'page')
  await expect(newTab).toHaveClass(/bg-blue-600/)
  expect(await listTab.getAttribute('aria-current')).toBeNull()
  for (const tab of [newTab, listTab]) {
    const box = await boxOf(tab)
    expect(box.height).toBeGreaterThanOrEqual(48)
  }

  const editorTabs = main(page).getByRole('tab', { name: 'Datos del flete', exact: true })
  await expect(editorTabs).toBeVisible()
  await expect(editorTabs).toHaveAttribute('aria-selected', 'true')

  const save = main(page).getByRole('button', { name: 'Guardar avance' })
  await expect(save).toBeVisible()
  await expect(save).toHaveAttribute('type', 'submit')
  const saveBox = await boxOf(save)
  expect(saveBox.height).toBeGreaterThanOrEqual(48)
  expect(saveBox.y + saveBox.height).toBeGreaterThan(844 - 40)

  // La cabecera es fija: al bajar, sigue pegada arriba.
  const header = main(page).locator('header').first()
  const headerBox = await boxOf(header)
  expect(headerBox.y).toBeCloseTo(0, 0)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  const scrolledHeader = await boxOf(header)
  expect(scrolledHeader.y).toBeCloseTo(0, 0)
  const scrolledSave = await boxOf(save)
  expect(scrolledSave.y + scrolledSave.height).toBeGreaterThan(844 - 40)
})

test('en escritorio las cuatro pestañas van en una fila, hay un solo panel visible y Guardar avance queda en la cabecera', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nuevo flete')
  await expect(main(page).getByText('En borrador', { exact: true })).toBeVisible()

  const tablist = main(page).getByRole('tablist', { name: 'Secciones del flete' })
  await expect(tablist).toBeVisible()
  await expect(tablist.getByRole('tab')).toHaveCount(4)
  const tabBoxes = []
  for (const label of tripTabs) {
    const tab = tablist.getByRole('tab', { name: label, exact: true })
    await expect(tab).toBeVisible()
    tabBoxes.push(await boxOf(tab))
  }
  for (let index = 1; index < tabBoxes.length; index += 1) {
    const previous = tabBoxes[index - 1]!
    const current = tabBoxes[index]!
    expect(current.x).toBeGreaterThan(previous.x)
    expect(Math.abs(current.y - previous.y)).toBeLessThan(4)
    expect(Math.abs(current.width - previous.width)).toBeLessThan(4)
  }

  const dataHeading = main(page).getByRole('heading', { level: 2, name: 'Datos del flete' })
  await expect(dataHeading).toBeVisible()
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Combustible y odómetro' }),
  ).toHaveCount(0)
  await expect(main(page).locator('[role="tabpanel"]:visible')).toHaveCount(1)
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Por completar cuando puedas' }),
  ).toHaveCount(0)
  await expect(main(page).getByRole('button', { name: '+ Carga', exact: true })).toHaveCount(0)

  await expect(main(page).getByText('Paso 1 de 4', { exact: true })).toBeVisible()

  const topBarTabs = page
    .getByRole('banner')
    .getByRole('navigation', { name: 'Navegación principal' })
  await expect(
    topBarTabs.getByRole('link', { name: 'Nuevo flete', exact: true }),
  ).toHaveAttribute('aria-current', 'page')
  await expect(
    topBarTabs.getByRole('link', { name: 'Ver mis fletes', exact: true }),
  ).not.toHaveAttribute('aria-current', 'page')
  // En escritorio la navegación vive solo en la barra superior, sin pestañas duplicadas en el main.
  await expect(main(page).getByRole('navigation')).toHaveCount(0)

  const save = main(page).getByRole('button', { name: 'Guardar avance' })
  await expect(save).toBeVisible()
  const saveBox = await boxOf(save)
  const dataBox = await boxOf(dataHeading)
  expect(saveBox.y).toBeLessThan(dataBox.y)
  expect(saveBox.x).toBeGreaterThan(dataBox.x)
})

test('cada pestaña muestra su panel con una sola fila vacía por sección y conserva el paso de Datos', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  await expect(main(page).getByRole('heading', { level: 2, name: 'Datos del flete' })).toBeVisible()
  await selectTripTab(page, 'Combustible y odómetro')
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Combustible y odómetro' }),
  ).toBeVisible()
  await expect(main(page).getByRole('group', { name: 'Carga 1', exact: true })).toHaveCount(1)
  await expect(main(page).locator('[role="tabpanel"]:visible')).toHaveCount(1)

  await selectTripTab(page, 'Gastos del flete')
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Gastos del flete' }),
  ).toBeVisible()
  await expect(main(page).getByRole('group', { name: 'Gasto 1', exact: true })).toHaveCount(1)
  await expect(main(page).locator('[role="tabpanel"]:visible')).toHaveCount(1)

  await selectTripTab(page, 'Abonos del flete')
  await expect(main(page).getByRole('heading', { level: 2, name: 'Abonos' })).toBeVisible()
  await expect(main(page).getByRole('group', { name: 'Abono 1', exact: true })).toHaveCount(1)
  await expect(main(page).locator('[role="tabpanel"]:visible')).toHaveCount(1)

  await selectTripTab(page, 'Datos del flete')
  await expect(main(page).getByText('Paso 1 de 4', { exact: true })).toBeVisible()
})

test('en escritorio con registros las secciones se consultan por pestaña y Guardar avance sigue en la cabecera', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'con-registros',
        date: '2026-12-15',
        origin: 'Maipú',
        destination: 'Rancagua',
        product: 'ca-24 Asfalto',
        arrival: '12:00',
        fuelLoads: [
          { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000, paymentMethod: 'cash' },
        ],
        advances: [{ id: 'abono-1', date: '2026-12-15', concept: 'Abono', amount: 150000 }],
      }),
    ],
    [
      seedExpense({
        id: 'gasto-1',
        tripId: 'con-registros',
        date: '2026-12-15',
        concept: 'Peaje',
        amount: 18400,
        category: 'toll',
        needsReview: false,
      }),
    ],
  )

  await page.goto('/fletes/con-registros/editar')
  await page.setViewportSize({ width: 1440, height: 900 })

  const save = main(page).getByRole('button', { name: 'Guardar avance' })
  await expect(save).toBeVisible()
  await expect(main(page).getByText('Completado', { exact: true })).toHaveCount(2)

  const dataHeading = main(page).getByRole('heading', { level: 2, name: 'Datos del flete' })
  const saveBox = await boxOf(save)
  const dataBox = await boxOf(dataHeading)
  expect(saveBox.y).toBeLessThan(dataBox.y)
  expect(saveBox.x).toBeGreaterThan(dataBox.x)

  for (const label of tripTabs.slice(1)) {
    await selectTripTab(page, label)
    const heading = label === 'Abonos del flete' ? 'Abonos' : label
    await expect(main(page).getByRole('heading', { level: 2, name: heading })).toBeVisible()
  }
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Combustible y odómetro' }),
  ).toHaveCount(0)
})
