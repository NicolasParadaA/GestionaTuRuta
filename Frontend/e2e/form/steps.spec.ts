import { expect, test, type Page } from '../fixtures'
import {
  boxOf,
  expectMinTouchTarget,
  installClock,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
  selectTripStep,
  serveLegacyNullFuelMethod,
} from '../support'

/**
 * S1 — Editor de flete como slider horizontal por pasos.
 *
 * Cubre las etiquetas exactas de los cuatro pasos, el indicador «Paso N de 4», los controles
 * anterior/siguiente de 48 px, la pista horizontal con pasos clicables, la navegación por
 * teclado, los paneles montados con los inactivos fuera del alcance del teclado, la conservación
 * de valores entre pasos y el ruteo de validación y bloqueos de término al paso responsable.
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
const stepControl = (page: Page, label: (typeof stepLabels)[number]) =>
  main(page).getByRole('button', { name: label, exact: true })
const stepIndicator = (page: Page) => main(page).getByText(/^Paso \d de 4$/)
const stepPanel = (page: Page, id: string) => main(page).locator(`#trip-editor-panel-${id}`)

test('el editor muestra los cuatro pasos exactos en riel horizontal con indicador y controles de 48 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  const group = stepGroup(page)
  await expect(group).toBeVisible()
  const controls = group.getByRole('button')
  await expect(controls).toHaveCount(4)

  const boxes = []
  for (const label of stepLabels) {
    const control = stepControl(page, label)
    await expect(control).toBeVisible()
    const box = await boxOf(control)
    expect(box.height, `alto de ${label}`).toBeGreaterThanOrEqual(48)
    boxes.push(box)
  }
  for (let index = 1; index < boxes.length; index += 1) {
    expect(boxes[index]!.x).toBeGreaterThan(boxes[index - 1]!.x)
    expect(Math.abs(boxes[index]!.y - boxes[index - 1]!.y)).toBeLessThan(4)
  }

  await expect(stepIndicator(page)).toHaveText('Paso 1 de 4')

  const previous = main(page).getByRole('button', { name: 'Paso anterior', exact: true })
  const next = main(page).getByRole('button', { name: 'Paso siguiente', exact: true })
  await expect(previous).toBeDisabled()
  await expect(next).toBeEnabled()
  await expectMinTouchTarget(previous)
  await expectMinTouchTarget(next)

  const data = stepControl(page, 'Datos del flete')
  await expect(data).toHaveAttribute('aria-current', 'step')
  await expect(data).toHaveAttribute('tabindex', '0')
  await expect(data).toHaveClass(/bg-blue-600/)
  for (const label of stepLabels.slice(1)) {
    const control = stepControl(page, label)
    await expect(control).not.toHaveAttribute('aria-current', 'step')
    await expect(control).toHaveAttribute('tabindex', '-1')
  }

  // Los cuatro paneles están montados; solo el activo queda accesible y visible.
  await expect(main(page).locator('[id^="trip-editor-panel-"]')).toHaveCount(4)
  for (const [id, label] of [
    ['data', 'Datos del flete'],
    ['fuel', 'Combustible y odómetro'],
    ['expenses', 'Gastos del flete'],
    ['advances', 'Abonos del flete'],
  ] as const) {
    const panel = stepPanel(page, id)
    await expect(panel).toHaveAttribute('role', 'region')
    await expect(panel).toHaveAttribute('aria-labelledby', await stepControl(page, label).getAttribute('id') ?? '')
  }
  await expect(main(page).getByRole('region', { name: 'Datos del flete', exact: true })).toBeVisible()
  for (const label of stepLabels.slice(1)) {
    await expect(main(page).getByRole('region', { name: label, exact: true })).toHaveCount(0)
  }
  await expect(stepPanel(page, 'fuel')).toHaveAttribute('aria-hidden', 'true')
  expect(await stepPanel(page, 'fuel').evaluate((node) => (node as HTMLElement).inert)).toBe(true)
  await expect(stepPanel(page, 'data')).not.toHaveAttribute('aria-hidden', 'true')

  await stepControl(page, 'Datos del flete').focus()
  await page.keyboard.press('ArrowRight')
  await expect(stepControl(page, 'Combustible y odómetro')).toBeFocused()

  await expect(stepPanel(page, 'fuel')).not.toHaveAttribute('aria-hidden', 'true')
  await expect(stepPanel(page, 'data')).toHaveAttribute('aria-hidden', 'true')
  expect(await stepPanel(page, 'data').evaluate((node) => (node as HTMLElement).inert)).toBe(true)
  await expect(stepIndicator(page)).toHaveText('Paso 2 de 4')
  await expect(stepControl(page, 'Combustible y odómetro')).toHaveAttribute('aria-current', 'step')
  await expect(main(page).getByRole('region', { name: 'Combustible y odómetro', exact: true })).toBeVisible()
  await expect(main(page).getByRole('region', { name: 'Datos del flete', exact: true })).toHaveCount(0)
})

test('los pasos avanzan y retroceden con controles, clics y teclado', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  const next = main(page).getByRole('button', { name: 'Paso siguiente', exact: true })
  const previous = main(page).getByRole('button', { name: 'Paso anterior', exact: true })

  await next.click()
  await expect(stepIndicator(page)).toHaveText('Paso 2 de 4')
  await expect(stepControl(page, 'Combustible y odómetro')).toHaveAttribute('aria-current', 'step')
  await previous.click()
  await expect(stepIndicator(page)).toHaveText('Paso 1 de 4')

  await stepControl(page, 'Gastos del flete').click()
  await expect(stepIndicator(page)).toHaveText('Paso 3 de 4')
  await expect(stepControl(page, 'Gastos del flete')).toHaveAttribute('aria-current', 'step')

  await stepControl(page, 'Abonos del flete').click()
  await expect(stepIndicator(page)).toHaveText('Paso 4 de 4')
  await expect(next).toBeDisabled()
  await expect(previous).toBeEnabled()

  await stepControl(page, 'Datos del flete').focus()
  await page.keyboard.press('ArrowRight')
  await expect(stepControl(page, 'Combustible y odómetro')).toBeFocused()
  await expect(stepIndicator(page)).toHaveText('Paso 2 de 4')

  await page.keyboard.press('End')
  await expect(stepControl(page, 'Abonos del flete')).toBeFocused()
  await expect(stepIndicator(page)).toHaveText('Paso 4 de 4')

  await page.keyboard.press('Home')
  await expect(stepControl(page, 'Datos del flete')).toBeFocused()
  await expect(stepIndicator(page)).toHaveText('Paso 1 de 4')

  await page.keyboard.press('ArrowLeft')
  await expect(stepControl(page, 'Abonos del flete')).toBeFocused()
  await expect(stepIndicator(page)).toHaveText('Paso 4 de 4')
})

test('los paneles inactivos siguen montados, conservan lo escrito y no son alcanzables por teclado', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  // Desde el último campo de Datos, Tab salta al pie y no entra a los paneles inactivos.
  await page.getByLabel('Observaciones', { exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect(
    main(page).getByRole('button', { name: 'Guardar avance', exact: true }),
  ).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByLabel('Observaciones', { exact: true })).toBeFocused()
  await expect(page.getByLabel('Odómetro inicial (km)', { exact: true })).toBeHidden()

  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-15')
  await page.getByLabel('N.º de guía', { exact: true }).fill('4825')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Observaciones', { exact: true }).fill('Descarga en patio')

  await selectTripStep(page, 'Combustible y odómetro')
  await page.getByLabel('Odómetro inicial (km)', { exact: true }).fill('120000')
  const load = page.getByRole('group', { name: 'Carga 1', exact: true })
  await load.getByLabel('Odómetro carga (km)', { exact: true }).fill('120100')
  await load.getByLabel('Litros', { exact: true }).fill('80')
  await load.getByLabel('Monto de combustible (CLP)', { exact: true }).fill('95000')
  await load.getByLabel('Fecha de carga', { exact: true }).fill('2026-12-14')
  await load.getByLabel('Número de guía', { exact: true }).fill('E2E-1')
  await load.getByLabel('Método de pago', { exact: true }).selectOption({ label: 'Efectivo' })

  await selectTripStep(page, 'Gastos del flete')
  const expense = page.getByRole('group', { name: 'Gasto 1', exact: true })
  await expense.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Peajes' })
  await expense.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')

  await selectTripStep(page, 'Abonos del flete')
  const advance = page.getByRole('group', { name: 'Abono 1', exact: true })
  await advance
    .getByLabel('Categoría del abono', { exact: true })
    .selectOption({ label: 'Otros' })
  await advance.getByLabel('Descripción del abono Otros', { exact: true }).fill('Abono')
  await advance.getByLabel('Monto recibido (CLP)', { exact: true }).fill('150000')

  await selectTripStep(page, 'Datos del flete')
  await expect(page.getByLabel('N.º de guía', { exact: true })).toHaveValue('4825')
  await expect(page.getByLabel('Origen', { exact: true })).toHaveValue('Maipú')
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue('Descarga en patio')

  await selectTripStep(page, 'Combustible y odómetro')
  await expect(page.getByLabel('Odómetro inicial (km)', { exact: true })).toHaveValue('120.000')
  await expect(load.getByLabel('Odómetro carga (km)', { exact: true })).toHaveValue('120.100')
  await expect(load.getByLabel('Litros', { exact: true })).toHaveValue('80')
  await expect(load.getByLabel('Monto de combustible (CLP)', { exact: true })).toHaveValue('95000')

  await selectTripStep(page, 'Gastos del flete')
  await expect(expense.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('toll')
  await expect(expense.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4000')

  await selectTripStep(page, 'Abonos del flete')
  await expect(advance.getByLabel('Categoría del abono', { exact: true })).toHaveValue('other')
  await expect(
    advance.getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveValue('Abono')
  await expect(advance.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('150000')

  await main(page).getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL('/fletes')

  const listed = await request.get('/trips')
  expect(listed.status()).toBe(200)
  const trips = (await listed.json()) as readonly {
    guide: string
    origin: string
    notes: string
    startOdometer: number | null
    fuelLoads: readonly { liters: number | null }[]
    advances: readonly {
      concept: string
      amount: number | null
      category: string | null
    }[]
  }[]
  expect(trips).toHaveLength(1)
  expect(trips[0]?.guide).toBe('4825')
  expect(trips[0]?.origin).toBe('Maipú')
  expect(trips[0]?.notes).toBe('Descarga en patio')
  expect(trips[0]?.startOdometer).toBe(120000)
  expect(trips[0]?.fuelLoads[0]?.liters).toBe(80)
  expect(trips[0]?.advances[0]).toMatchObject({
    concept: 'Abono',
    amount: 150000,
    category: 'other',
  })
})

test('en escritorio la edición muestra los cuatro pasos en una fila y cada panel conserva sus datos', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const tripId = 'flete-pasos'
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: tripId,
        date: '2026-12-15',
        deliveryDate: '2026-12-15',
        guide: '4825',
        origin: 'Maipú',
        destination: 'Rancagua',
        fuelLoads: [
          { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000, paymentMethod: 'cash' },
        ],
        advances: [
          {
            id: 'abono-1',
            date: '',
            concept: 'Abono',
            amount: 150000,
            category: 'other',
          },
        ],
      }),
    ],
    [
      seedExpense({
        id: 'gasto-1',
        tripId,
        date: '',
        concept: 'Peaje',
        amount: 18400,
        category: 'toll',
        needsReview: false,
      }),
    ],
  )
  await page.goto(`/fletes/${tripId}/editar`)

  const group = stepGroup(page)
  await expect(group).toBeVisible()
  const boxes = []
  for (const label of stepLabels) {
    const control = stepControl(page, label)
    const box = await boxOf(control)
    expect(box.height, `alto de ${label} en escritorio`).toBeGreaterThanOrEqual(48)
    boxes.push(box)
  }
  for (let index = 1; index < boxes.length; index += 1) {
    expect(boxes[index]!.x).toBeGreaterThan(boxes[index - 1]!.x)
    expect(Math.abs(boxes[index]!.y - boxes[index - 1]!.y)).toBeLessThan(4)
  }
  await expect(stepIndicator(page)).toHaveText('Paso 1 de 4')

  await expect(main(page).getByLabel('N.º de guía', { exact: true })).toHaveValue('4825')
  await selectTripStep(page, 'Combustible y odómetro')
  await expect(
    page.getByRole('group', { name: 'Carga 1', exact: true }).getByLabel('Litros', { exact: true }),
  ).toHaveValue('80,00')
  await selectTripStep(page, 'Gastos del flete')
  await expect(
    page
      .getByRole('group', { name: 'Gasto 1', exact: true })
      .getByLabel('Categoría del gasto', { exact: true }),
  ).toHaveValue('toll')
  await selectTripStep(page, 'Abonos del flete')
  await expect(
    page
      .getByRole('group', { name: 'Abono 1', exact: true })
      .getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveValue('Abono')
  await expect(stepIndicator(page)).toHaveText('Paso 4 de 4')
})

test('un error de validación en un paso oculto mueve al paso responsable y enfoca el primer campo inválido', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-15')
  await selectTripStep(page, 'Combustible y odómetro')
  const input = page
    .getByRole('group', { name: 'Carga 1', exact: true })
    .getByLabel('Litros', { exact: true })
  await input.fill('abc')
  await expect(
    page.getByText('Escribe los litros como un número, por ejemplo 325,25.', { exact: true }),
  ).toBeVisible()

  await selectTripStep(page, 'Gastos del flete')
  await main(page).getByRole('button', { name: 'Guardar avance', exact: true }).click()

  await expect(stepControl(page, 'Combustible y odómetro')).toHaveAttribute('aria-current', 'step')
  await expect(stepIndicator(page)).toHaveText('Paso 2 de 4')
  await expect(input).toBeVisible()
  await expect(input).toBeFocused()
  await expect(
    page.getByText('Revisa los litros de las cargas: deben ser números no negativos.', {
      exact: true,
    }),
  ).toBeVisible()
  await expect(page).toHaveURL('/fletes/nuevo')
})

test('un bloqueo de término mueve al paso del primer dato faltante', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'flete-sin-metodo',
      date: '2026-12-14',
      deliveryDate: '2026-12-15',
      freightValue: 1000000,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'Asfalto',
      fuelLoads: [
        { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000, paymentMethod: 'cash' },
      ],
      advances: [
        {
          id: 'abono-1',
          date: '2026-12-14',
          concept: 'Abono',
          amount: 150000,
          category: 'other',
        },
      ],
    }),
    seedTrip({
      id: 'flete-sin-entrega',
      date: '2026-12-14',
      deliveryDate: null,
      freightValue: 1000000,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'Asfalto',
      advances: [
        {
          id: 'abono-1',
          date: '2026-12-14',
          concept: 'Abono',
          amount: 150000,
          category: 'other',
        },
      ],
    }),
  ])
  await serveLegacyNullFuelMethod(page, 'carga-1')

  await page.goto('/fletes/flete-sin-metodo/editar')
  await selectTripStep(page, 'Combustible y odómetro')
  const missingMethod = page
    .getByRole('group', { name: 'Carga 1', exact: true })
    .getByLabel('Método de pago', { exact: true })
  await expect(missingMethod).toHaveValue('')
  await expect(missingMethod.locator('option:checked')).toHaveText('Selecciona el método de pago')
  await expect(missingMethod.locator('option').first()).toBeDisabled()
  await selectTripStep(page, 'Gastos del flete')
  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const fuelDialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await expect(fuelDialog.getByRole('alert')).toContainText(
    'Falta especificar el método de pago de las cargas para terminar el flete.',
  )
  await fuelDialog.getByRole('button', { name: 'Sí, terminar flete', exact: true }).click()
  await expect(fuelDialog).toBeVisible()
  await expect(stepControl(page, 'Combustible y odómetro')).toHaveAttribute('aria-current', 'step')
  await expect(stepIndicator(page)).toHaveText('Paso 2 de 4')
  await fuelDialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(fuelDialog).toBeHidden()

  await page.goto('/fletes/flete-sin-entrega/editar')
  await selectTripStep(page, 'Abonos del flete')
  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const dateDialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await dateDialog.getByRole('button', { name: 'Sí, terminar flete', exact: true }).click()
  await expect(dateDialog).toBeVisible()
  await expect(stepControl(page, 'Datos del flete')).toHaveAttribute('aria-current', 'step')
  await expect(stepIndicator(page)).toHaveText('Paso 1 de 4')
  await dateDialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dateDialog).toBeHidden()
})
