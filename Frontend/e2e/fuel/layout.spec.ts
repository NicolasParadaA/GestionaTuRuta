import { expect, test } from '../fixtures'
import {
  boxOf,
  expectMinTouchTarget,
  fuelLoadGroup,
  seedApiTripsWithExpenses,
  seedTrip,
  selectTripTab,
} from '../support'

/**
 * S9 — layout de la fila de carga y alineación del método de pago.
 *
 * En escritorio, cuando la fecha y la guía muestran sus errores y sus celdas ganan altura, la
 * etiqueta y el selector de método de pago siguen alineados arriba con los controles vecinos y
 * conservan su altura de 48 px. El placeholder sigue deshabilitado y en móvil la fila sigue
 * siendo usable sin desbordar.
 */

const tripWithLoad = seedTrip({
  id: 'flete-metodo-layout',
  date: '2026-12-14',
  origin: 'Maipú',
  destination: 'Rancagua',
  product: 'Asfalto',
  fuelLoads: [
    { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000, paymentMethod: 'cash' },
  ],
})

test('en escritorio con errores de fecha y guía el método de pago queda alineado arriba y conserva 48 px', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [tripWithLoad])
  await page.goto(`/fletes/${tripWithLoad.id}/editar`)
  await selectTripTab(page, 'Combustible y odómetro')

  const load = fuelLoadGroup(page, 1)
  const date = load.getByLabel('Fecha de carga', { exact: true })
  const guide = load.getByLabel('Número de guía', { exact: true })
  const method = load.getByLabel('Método de pago', { exact: true })
  await date.fill('')
  await guide.fill('')
  await expect(load.getByRole('alert')).toHaveCount(2)

  const [methodLabelBox, dateLabelBox, guideLabelBox, methodBox, dateBox, guideBox] =
    await Promise.all([
      boxOf(load.getByText('Método de pago', { exact: true })),
      boxOf(load.getByText('Fecha de carga', { exact: true })),
      boxOf(load.getByText('Número de guía', { exact: true })),
      boxOf(method),
      boxOf(date),
      boxOf(guide),
    ])

  for (const control of [date, guide, method]) {
    const box = await boxOf(control)
    expect(box.height, 'alto de control de carga').toBeGreaterThanOrEqual(48)
  }
  expect(
    Math.abs(methodLabelBox.y - dateLabelBox.y),
    'etiqueta de método alineada con la de fecha',
  ).toBeLessThan(4)
  expect(
    Math.abs(methodLabelBox.y - guideLabelBox.y),
    'etiqueta de método alineada con la de guía',
  ).toBeLessThan(4)
  expect(
    Math.abs(methodBox.y - dateBox.y),
    'selector de método alineado con el input de fecha',
  ).toBeLessThan(4)
  expect(
    Math.abs(methodBox.y - guideBox.y),
    'selector de método alineado con el input de guía',
  ).toBeLessThan(4)

  await expect(method.locator('option').first()).toBeDisabled()
  await expect(method.locator('option').first()).toHaveText('Selecciona el método de pago')
})

test('en móvil la fila de carga con errores sigue usable y el selector de método mide 48 px', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [tripWithLoad])
  await page.goto(`/fletes/${tripWithLoad.id}/editar`)
  await selectTripTab(page, 'Combustible y odómetro')

  const load = fuelLoadGroup(page, 1)
  await load.getByLabel('Fecha de carga', { exact: true }).fill('')
  await load.getByLabel('Número de guía', { exact: true }).fill('')
  await expect(load.getByRole('alert')).toHaveCount(2)

  const method = load.getByLabel('Método de pago', { exact: true })
  await expect(method).toBeVisible()
  await expect(method).toBeEnabled()
  const methodBox = await expectMinTouchTarget(method)
  expect(methodBox.x).toBeGreaterThanOrEqual(0)
  expect(methodBox.x + methodBox.width).toBeLessThanOrEqual(390)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    'la fila de carga no desborda horizontalmente en móvil',
  ).toBe(true)

  await method.selectOption({ label: 'Shell (crédito)' })
  await expect(method).toHaveValue('shell')
})
