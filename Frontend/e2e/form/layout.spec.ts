import { expect, test, type Page } from '../fixtures'
import {
  boxOf,
  expectMinTouchTarget,
  installClock,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
  selectTripStep,
} from '../support'

/**
 * S1 — Editor de flete como slider horizontal por pasos: layout y responsive.
 *
 * Cubre la cabecera fija móvil con volver y badge, los controles de paso de 48 px, el indicador
 * «Paso N de 4», un solo panel visible a la vez con los cuatro montados, la ausencia de la
 * navegación local de fletes y las acciones persistentes de guardado y término.
 */

const main = (page: Page) => page.getByRole('main')
const stepLabels = [
  'Datos del flete',
  'Combustible y odómetro',
  'Gastos del flete',
  'Abonos del flete',
] as const
const stepGroup = (page: Page) =>
  main(page).getByRole('group', { name: 'Secciones del flete' })
const stepIndicator = (page: Page) => main(page).getByText(/^Paso \d de 4$/)
const stepControl = (page: Page, label: (typeof stepLabels)[number]) =>
  main(page).getByRole('button', { name: label, exact: true })

test('en móvil la cabecera fija, el volver, los controles de paso y Guardar avance cumplen 48 px', async ({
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

  // La navegación local «Nuevo flete» / «Ver mis fletes» ya no existe en el editor.
  await expect(main(page).getByRole('navigation')).toHaveCount(0)
  await expect(main(page).getByRole('link', { name: 'Nuevo flete', exact: true })).toHaveCount(0)
  await expect(main(page).getByRole('link', { name: 'Ver mis fletes', exact: true })).toHaveCount(0)
  await expect(page.getByRole('banner')).toBeHidden()

  const group = stepGroup(page)
  await expect(group).toBeVisible()
  await expect(group.getByRole('button')).toHaveCount(4)
  await expect(stepIndicator(page)).toHaveText('Paso 1 de 4')

  const previous = main(page).getByRole('button', { name: 'Paso anterior', exact: true })
  const next = main(page).getByRole('button', { name: 'Paso siguiente', exact: true })
  await expectMinTouchTarget(previous)
  await expectMinTouchTarget(next)

  for (const label of stepLabels) {
    const control = stepControl(page, label)
    await expect(control).toBeVisible()
    const box = await boxOf(control)
    expect(box.height, `alto de ${label}`).toBeGreaterThanOrEqual(48)
  }
  const dataControl = stepControl(page, 'Datos del flete')
  await expect(dataControl).toHaveAttribute('aria-current', 'step')
  await expect(dataControl).toHaveClass(/bg-blue-600/)

  await expect(main(page).locator('[id^="trip-editor-panel-"]')).toHaveCount(4)
  await expect(main(page).getByRole('region', { name: 'Datos del flete', exact: true })).toBeVisible()
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Combustible y odómetro' }),
  ).toHaveCount(0)
  await expect(main(page).locator('[id^="trip-editor-panel-"]:visible')).toHaveCount(1)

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

test('en escritorio los cuatro pasos van en una fila, hay un solo panel visible y Guardar avance queda en la cabecera', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nuevo flete')
  await expect(main(page).getByText('En borrador', { exact: true })).toBeVisible()

  const group = stepGroup(page)
  await expect(group).toBeVisible()
  await expect(group.getByRole('button')).toHaveCount(4)
  const stepBoxes = []
  for (const label of stepLabels) {
    const control = stepControl(page, label)
    await expect(control).toBeVisible()
    const box = await boxOf(control)
    expect(box.height, `alto de ${label}`).toBeGreaterThanOrEqual(48)
    stepBoxes.push(box)
  }
  for (let index = 1; index < stepBoxes.length; index += 1) {
    const previous = stepBoxes[index - 1]!
    const current = stepBoxes[index]!
    expect(current.x).toBeGreaterThan(previous.x)
    expect(Math.abs(current.y - previous.y)).toBeLessThan(4)
  }

  const dataHeading = main(page).getByRole('heading', { level: 2, name: 'Datos del flete' })
  await expect(dataHeading).toBeVisible()
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Combustible y odómetro' }),
  ).toHaveCount(0)
  await expect(main(page).getByRole('region', { name: 'Datos del flete', exact: true })).toBeVisible()
  await expect(main(page).locator('[id^="trip-editor-panel-"]:visible')).toHaveCount(1)
  await expect(main(page).locator('[id^="trip-editor-panel-"]')).toHaveCount(4)
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Por completar cuando puedas' }),
  ).toHaveCount(0)
  await expect(main(page).getByRole('button', { name: '+ Carga', exact: true })).toHaveCount(0)

  await expect(stepIndicator(page)).toHaveText('Paso 1 de 4')
  await expect(main(page).getByText('Paso 1 de 4', { exact: true })).toHaveCount(1)

  const topBarNav = page
    .getByRole('banner')
    .getByRole('navigation', { name: 'Navegación principal' })
  await expect(topBarNav.getByRole('link', { name: 'Menú inicio', exact: true })).toBeVisible()
  await expect(topBarNav.getByRole('link', { name: 'Ver mis fletes', exact: true })).toBeVisible()
  await expect(topBarNav.getByRole('link', { name: 'Ver mis gastos', exact: true })).toBeVisible()
  await expect(topBarNav.getByRole('link', { name: 'Utilidad', exact: true })).toBeVisible()
  await expect(topBarNav.getByRole('link', { name: 'Nuevo flete', exact: true })).toHaveCount(0)
  // En escritorio la navegación vive solo en la barra superior, sin pestañas duplicadas en el main.
  await expect(main(page).getByRole('navigation')).toHaveCount(0)

  const back = main(page).getByRole('button', { name: 'Volver atrás' })
  await expect(back).toBeVisible()
  await expectMinTouchTarget(back)

  const save = main(page).getByRole('button', { name: 'Guardar avance' })
  await expect(save).toBeVisible()
  const saveBox = await boxOf(save)
  const dataBox = await boxOf(dataHeading)
  expect(saveBox.y).toBeLessThan(dataBox.y)
  expect(saveBox.x).toBeGreaterThan(dataBox.x)
})

test('cada paso muestra su panel con una sola fila vacía por sección y conserva el indicador de Datos', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  await expect(main(page).getByRole('heading', { level: 2, name: 'Datos del flete' })).toBeVisible()
  await selectTripStep(page, 'Combustible y odómetro')
  await expect(stepIndicator(page)).toHaveText('Paso 2 de 4')
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Combustible y odómetro' }),
  ).toBeVisible()
  await expect(main(page).getByRole('group', { name: 'Carga 1', exact: true })).toHaveCount(1)
  await expect(main(page).locator('[id^="trip-editor-panel-"]:visible')).toHaveCount(1)

  await selectTripStep(page, 'Gastos del flete')
  await expect(stepIndicator(page)).toHaveText('Paso 3 de 4')
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Gastos del flete' }),
  ).toBeVisible()
  await expect(main(page).getByRole('group', { name: 'Gasto 1', exact: true })).toHaveCount(1)
  await expect(main(page).locator('[id^="trip-editor-panel-"]:visible')).toHaveCount(1)

  await selectTripStep(page, 'Abonos del flete')
  await expect(stepIndicator(page)).toHaveText('Paso 4 de 4')
  await expect(main(page).getByRole('heading', { level: 2, name: 'Abonos' })).toBeVisible()
  await expect(main(page).getByRole('group', { name: 'Abono 1', exact: true })).toHaveCount(1)
  await expect(main(page).locator('[id^="trip-editor-panel-"]:visible')).toHaveCount(1)

  await selectTripStep(page, 'Datos del flete')
  await expect(stepIndicator(page)).toHaveText('Paso 1 de 4')
})

test('en escritorio con registros los pasos se recorren en orden y Guardar avance sigue en la cabecera', async ({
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
        advances: [
          {
            id: 'abono-1',
            date: '2026-12-15',
            concept: 'Abono',
            amount: 150000,
            category: 'toll',
          },
        ],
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
  await expect(main(page).getByText('En ruta', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Sin terminar', { exact: true })).toBeVisible()
  // Solo el rótulo de avance de Datos del flete dice Completado: el flete sigue sin terminar.
  await expect(main(page).getByText('Completado', { exact: true })).toHaveCount(1)

  const dataHeading = main(page).getByRole('heading', { level: 2, name: 'Datos del flete' })
  const saveBox = await boxOf(save)
  const dataBox = await boxOf(dataHeading)
  expect(saveBox.y).toBeLessThan(dataBox.y)
  expect(saveBox.x).toBeGreaterThan(dataBox.x)

  for (const [index, label] of stepLabels.slice(1).entries()) {
    await selectTripStep(page, label)
    await expect(stepIndicator(page)).toHaveText(`Paso ${index + 2} de 4`)
    const heading = label === 'Abonos del flete' ? 'Abonos' : label
    await expect(main(page).getByRole('heading', { level: 2, name: heading })).toBeVisible()
  }
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Combustible y odómetro' }),
  ).toHaveCount(0)
})
