import { expect, test, type Page } from '../fixtures'
import {
  boxOf,
  expectMinTouchTarget,
  installClock,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
} from '../support'

/**
 * T6 — shell del formulario Nuevo/Editar flete: layout y responsive (S5, S6, S7, S9, S10).
 *
 * Cubre la cabecera fija móvil con volver, badge, subtítulo y pestañas locales; la acción fija
 * «Guardar avance» de 48 px; la cabecera y grilla de 12 columnas en escritorio; el layout del
 * estado vacío con el acordeón «Por completar cuando puedas»; los textos exactos del acordeón y
 * el orden/ubicación de «Guardar avance» con registros en escritorio.
 *
 * El reloj se fija en diciembre de 2026 para que cualquier fecha o estado derivado sea estable.
 */

const main = (page: Page) => page.getByRole('main')

test('en móvil la cabecera fija, el volver, las pestañas, el badge y Guardar avance fijo cumplen 48 px', async ({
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

test('en escritorio el estado vacío muestra Datos a la izquierda, el acordeón y Guardar avance bajo la columna derecha', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nuevo flete')
  await expect(main(page).getByText('En borrador', { exact: true })).toBeVisible()
  await expect(
    main(page).getByText('Escribe lo que tengas a mano. El resto puede esperar.', {
      exact: true,
    }),
  ).toHaveCount(0)

  const dataHeading = main(page).getByRole('heading', { level: 2, name: 'Datos del flete' })
  const sideHeading = main(page).getByRole('heading', {
    level: 2,
    name: 'Por completar cuando puedas',
  })
  await expect(dataHeading).toBeVisible()
  await expect(sideHeading).toBeVisible()
  const dataBox = await boxOf(dataHeading)
  const sideBox = await boxOf(sideHeading)
  expect(sideBox.x).toBeGreaterThan(dataBox.x)

  await expect(main(page).getByText('Paso 1 de 4', { exact: true })).toBeVisible()

  const topBarTabs = page
    .getByRole('banner')
    .getByRole('navigation', { name: 'Navegación principal' })
  await expect(topBarTabs.getByRole('link', { name: 'Nuevo flete', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(
    topBarTabs.getByRole('link', { name: 'Ver mis fletes', exact: true }),
  ).not.toHaveAttribute('aria-current', 'page')
  // En escritorio la navegación vive solo en la barra superior, sin pestañas duplicadas en el main.
  await expect(main(page).getByRole('navigation')).toHaveCount(0)

  const save = main(page).getByRole('button', { name: 'Guardar avance' })
  await expect(save).toBeVisible()
  const saveBox = await boxOf(save)
  const collapsed = main(page).getByRole('button', { name: '+ Carga', exact: true })
  const collapsedBox = await boxOf(collapsed)
  expect(saveBox.y).toBeGreaterThan(collapsedBox.y)
  expect(saveBox.x).toBeGreaterThan(dataBox.x)
})

test('el acordeón «Por completar cuando puedas» muestra los textos exactos y al expandir no duplica filas vacías', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  const rows = [
    { title: 'Combustible y odómetro', subtitle: 'Sin cargas anotadas', action: '+ Carga' },
    { title: 'Gastos del flete', subtitle: 'Peajes y otros', action: '+ Gasto' },
    { title: 'Abonos', subtitle: 'Plata recibida de la empresa', action: '+ Abono' },
  ] as const

  for (const row of rows) {
    await expect(main(page).getByText(row.title, { exact: true })).toBeVisible()
    await expect(main(page).getByText(row.subtitle, { exact: true })).toBeVisible()
    const button = main(page).getByRole('button', { name: row.action, exact: true })
    await expect(button).toBeVisible()
    await expect(button).toHaveAttribute('type', 'button')
    const box = await boxOf(button)
    expect(box.height).toBeGreaterThanOrEqual(48)
  }

  // Expandir Combustible no crea una segunda fila vacía y deja las otras dos acciones disponibles.
  await main(page).getByRole('button', { name: '+ Carga', exact: true }).click()
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Combustible y odómetro' }),
  ).toBeVisible()
  await expect(main(page).getByRole('group', { name: 'Carga 1', exact: true })).toHaveCount(1)
  await expect(main(page).getByRole('button', { name: '+ Gasto', exact: true })).toBeVisible()
  await expect(main(page).getByRole('button', { name: '+ Abono', exact: true })).toBeVisible()

  // Expandir Gastos mantiene Abonos disponible y tampoco duplica filas.
  await main(page).getByRole('button', { name: '+ Gasto', exact: true }).click()
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Gastos del flete' }),
  ).toBeVisible()
  await expect(main(page).getByRole('group', { name: 'Gasto 1', exact: true })).toHaveCount(1)
  await expect(main(page).getByRole('button', { name: '+ Abono', exact: true })).toBeVisible()

  // Expandir Abonos deja las tres secciones abiertas, todavía en «Paso 1 de 4».
  await main(page).getByRole('button', { name: '+ Abono', exact: true }).click()
  await expect(main(page).getByRole('group', { name: 'Abono 1', exact: true })).toHaveCount(1)
  await expect(main(page).getByRole('button', { name: '+ Carga', exact: true })).toHaveCount(0)
  await expect(main(page).getByText('Paso 1 de 4', { exact: true })).toBeVisible()
})

test('en escritorio con registros Guardar avance va arriba a la derecha y Combustible queda sobre Gastos y Abonos', async ({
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
  await expect(main(page).getByRole('heading', { name: 'Registros del flete' })).toBeVisible()
  for (const heading of ['Combustible y odómetro', 'Gastos del flete', 'Abonos']) {
    await expect(main(page).getByRole('heading', { level: 2, name: heading })).toBeVisible()
  }
  await expect(main(page).getByText('Completado', { exact: true })).toHaveCount(2)

  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(main(page).getByRole('heading', { name: 'Registros del flete' })).toBeHidden()

  const save = main(page).getByRole('button', { name: 'Guardar avance' })
  const dataHeading = main(page).getByRole('heading', { level: 2, name: 'Datos del flete' })
  const fuelHeading = main(page).getByRole('heading', {
    level: 2,
    name: 'Combustible y odómetro',
  })
  const expensesHeading = main(page).getByRole('heading', { level: 2, name: 'Gastos del flete' })
  const advancesHeading = main(page).getByRole('heading', { level: 2, name: 'Abonos' })

  const saveBox = await boxOf(save)
  const dataBox = await boxOf(dataHeading)
  const fuelBox = await boxOf(fuelHeading)
  const expensesBox = await boxOf(expensesHeading)
  const advancesBox = await boxOf(advancesHeading)

  expect(saveBox.y).toBeLessThan(dataBox.y)
  expect(saveBox.x).toBeGreaterThan(dataBox.x)
  expect(fuelBox.x).toBeGreaterThan(dataBox.x)
  expect(expensesBox.x).toBeGreaterThan(dataBox.x)
  expect(advancesBox.x).toBeGreaterThan(expensesBox.x)
  expect(Math.abs(advancesBox.y - expensesBox.y)).toBeLessThan(4)
  expect(fuelBox.y).toBeLessThan(expensesBox.y)
})
