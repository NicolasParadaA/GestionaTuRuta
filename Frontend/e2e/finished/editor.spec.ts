import { expect, test, type Page } from '../fixtures'
import {
  group,
  openTripCard,
  openTripEditor,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
  selectTripTab,
} from '../support'

/**
 * S4 — terminar y reabrir un flete desde su editor con confirmación, bloqueo de edición y caché
 * compartida. Tras terminar, la API rechaza ediciones con 409 y el editor queda en solo lectura;
 * tras reabrir, vuelve a ser editable y guarda cambios.
 */

const main = (page: Page) => page.getByRole('main')

const tripId = 'flete-por-terminar'

async function seedEditableTrip(page: Page, request: Parameters<typeof seedApiTripsWithExpenses>[1]) {
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: tripId,
        date: '2026-12-14',
        deliveryDate: '2026-12-15',
        freightValue: 1000000,
        guide: '7788',
        origin: 'Maipú',
        destination: 'Rancagua',
        product: 'ca-24 Asfalto',
        startOdometer: 120000,
        endOdometer: 120400,
        departure: '07:30',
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
    ],
    [
      seedExpense({
        id: 'gasto-1',
        tripId,
        date: '2026-12-14',
        concept: 'Peaje',
        amount: 18400,
        category: 'toll',
      }),
    ],
  )
}

test('terminar un flete pide confirmación, bloquea el editor, actualiza la lista y la API rechaza cambios; reabrir restaura la edición', async ({
  page,
  request,
}) => {
  test.setTimeout(180000)
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedEditableTrip(page, request)
  await openTripEditor(page, tripId)

  await expect(main(page).getByText('Sin terminar', { exact: true })).toBeVisible()
  await expect(main(page).getByRole('button', { name: 'Terminar flete', exact: true })).toBeVisible()
  await expect(main(page).getByRole('button', { name: 'Guardar avance', exact: true })).toBeVisible()

  // Cancelar la confirmación no cambia nada.
  await main(page).getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const finishDialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await expect(finishDialog).toBeVisible()
  await finishDialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(finishDialog).toBeHidden()
  await expect(main(page).getByText('Sin terminar', { exact: true })).toBeVisible()

  await main(page).getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const confirmFinish = page
    .getByRole('dialog', { name: '¿Terminar este flete?' })
    .getByRole('button', { name: 'Sí, terminar flete', exact: true })
  await confirmFinish.click()
  await expect(page.getByRole('dialog', { name: '¿Terminar este flete?' })).toBeHidden()

  // El editor queda en solo lectura con el indicador verde.
  await expect(main(page).getByText('Terminado', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Sin terminar', { exact: true })).toHaveCount(0)
  await expect(main(page).getByRole('button', { name: 'Terminar flete', exact: true })).toHaveCount(0)
  await expect(main(page).getByRole('button', { name: 'Guardar avance', exact: true })).toHaveCount(0)
  await expect(main(page).getByRole('button', { name: 'Reabrir flete', exact: true })).toBeVisible()

  for (const label of [
    'Fecha',
    'Valor del flete',
    'N.º de guía',
    'Origen',
    'Destino',
    'Producto',
    'Toneladas',
    'Hora de salida',
    'Hora de llegada',
    'Observaciones',
    'Odómetro inicial (km)',
    'Odómetro final (km)',
  ]) {
    await expect(page.getByLabel(label, { exact: true }), `${label} bloqueado`).toBeDisabled()
  }

  await selectTripTab(page, 'Combustible y odómetro')
  const fuel = group(page, 'Carga 1')
  await expect(fuel.getByLabel('Odómetro carga', { exact: true })).toBeDisabled()
  await expect(fuel.getByLabel('Fecha de carga', { exact: true })).toBeDisabled()
  await expect(fuel.getByLabel('Número de guía', { exact: true })).toBeDisabled()
  await expect(fuel.getByLabel('Método de pago', { exact: true })).toBeDisabled()
  await expect(fuel.getByRole('button', { name: 'Eliminar carga 1', exact: true })).toBeDisabled()
  await expect(main(page).getByRole('button', { name: 'Agregar otra carga', exact: true })).toBeDisabled()

  await selectTripTab(page, 'Gastos del flete')
  const expense = group(page, 'Gasto 1')
  await expect(expense.getByLabel('Categoría del gasto', { exact: true })).toBeDisabled()
  await expect(expense.getByRole('button', { name: 'Eliminar gasto 1', exact: true })).toBeDisabled()
  await expect(main(page).getByRole('button', { name: 'Agregar gasto', exact: true })).toBeDisabled()

  await selectTripTab(page, 'Abonos del flete')
  const advance = group(page, 'Abono 1')
  await expect(advance.getByLabel('Categoría del abono', { exact: true })).toBeDisabled()
  await expect(
    advance.getByLabel('Descripción del abono Otros', { exact: true }),
  ).toBeDisabled()
  await expect(advance.getByRole('button', { name: 'Eliminar abono 1', exact: true })).toBeDisabled()
  await expect(main(page).getByRole('button', { name: 'Agregar abono', exact: true })).toBeDisabled()

  // La API persistió finished y rechaza editar el flete o sus gastos con 409.
  const storedResponse = await request.get(`/trips/${tripId}`)
  expect(storedResponse.status()).toBe(200)
  const stored = (await storedResponse.json()) as { finished: boolean }
  expect(stored.finished).toBe(true)

  const rejectedTrip = await request.put(`/trips/${tripId}`, { data: stored })
  expect(rejectedTrip.status()).toBe(409)
  expect(await rejectedTrip.json()).toEqual({ error: { message: 'Trip is finished' } })

  const rejectedTripExpenses = await request.put(`/trips/${tripId}/expenses`, {
    data: { expenses: [] },
  })
  expect(rejectedTripExpenses.status()).toBe(409)
  expect(await rejectedTripExpenses.json()).toEqual({ error: { message: 'Trip is finished' } })

  const allExpensesResponse = await request.get('/expenses')
  expect(allExpensesResponse.status()).toBe(200)
  const allExpenses = await allExpensesResponse.json()
  const rejectedExpenses = await request.put('/expenses', {
    data: { expenses: allExpenses, removed: [] },
  })
  expect(rejectedExpenses.status()).toBe(409)
  expect(await rejectedExpenses.json()).toEqual({ error: { message: 'Trip is finished' } })

  // La caché actualizada lleva el flete a Fletes terminados: vuelve allí en verde, sin «Seguir editando».
  await main(page).getByRole('button', { name: 'Volver atrás' }).click()
  await expect(page).toHaveURL('/fletes/terminados')
  const finishedRow = page.getByRole('listitem').filter({ hasText: 'Maipú → Rancagua' })
  await expect(finishedRow.getByText('Terminado', { exact: true })).toBeVisible()
  await openTripCard(finishedRow)
  await expect(finishedRow.getByRole('link', { name: 'Seguir editando', exact: true })).toHaveCount(0)

  // El enlace del título sigue abriendo el flete terminado en solo lectura.
  await finishedRow.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(`/fletes/${tripId}/editar`)
  await expect(main(page).getByText('Terminado', { exact: true })).toBeVisible()
  await expect(main(page).getByRole('button', { name: 'Reabrir flete', exact: true })).toBeVisible()

  // Reabrir pide confirmación, actualiza el estado y devuelve la edición.
  await main(page).getByRole('button', { name: 'Reabrir flete', exact: true }).click()
  const reopenDialog = page.getByRole('dialog', { name: '¿Reabrir este flete?' })
  await expect(reopenDialog).toBeVisible()
  await reopenDialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(reopenDialog).toBeHidden()
  await expect(main(page).getByText('Terminado', { exact: true })).toBeVisible()

  await main(page).getByRole('button', { name: 'Reabrir flete', exact: true }).click()
  await page
    .getByRole('dialog', { name: '¿Reabrir este flete?' })
    .getByRole('button', { name: 'Sí, reabrir flete', exact: true })
    .click()
  await expect(page.getByRole('dialog', { name: '¿Reabrir este flete?' })).toBeHidden()

  await expect(main(page).getByText('Sin terminar', { exact: true })).toBeVisible()
  await expect(main(page).getByRole('button', { name: 'Reabrir flete', exact: true })).toHaveCount(0)
  await expect(main(page).getByRole('button', { name: 'Guardar avance', exact: true })).toBeVisible()
  await expect(page.getByLabel('Destino', { exact: true })).toBeEnabled()
  await selectTripTab(page, 'Gastos del flete')
  await expect(group(page, 'Gasto 1').getByLabel('Categoría del gasto', { exact: true })).toBeEnabled()

  await selectTripTab(page, 'Datos del flete')
  await page.getByLabel('Destino', { exact: true }).fill('San Bernardo')
  await main(page).getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL('/fletes')
  const reopenedRow = page.getByRole('listitem').filter({ hasText: 'Maipú → San Bernardo' })
  await expect(reopenedRow.getByText('Sin terminar', { exact: true })).toBeVisible()
  await openTripCard(reopenedRow)
  await expect(
    reopenedRow.getByRole('link', { name: 'Seguir editando', exact: true }),
  ).toBeVisible()
})

test('si terminar falla, el editor conserva lo escrito y el estado sin terminar', async ({
  page,
  request,
}) => {
  await seedEditableTrip(page, request)
  let failFinish = true
  await page.route(`**/trips/${tripId}/finished`, async (route) => {
    if (route.request().method() === 'PUT' && failFinish) {
      failFinish = false
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'fallo simulado' } }),
      })
      return
    }
    await route.continue()
  })

  await openTripEditor(page, tripId)
  await page.getByLabel('Destino', { exact: true }).fill('Cambio sin guardar')
  await main(page).getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  const confirm = dialog.getByRole('button', { name: 'Sí, terminar flete', exact: true })
  await confirm.click()

  await expect(confirm).toBeEnabled()
  await expect(confirm.locator('i.pi-spinner')).toHaveCount(0)
  await expect(dialog.getByRole('alert')).toContainText(
    'No pudimos terminar el flete. Inténtalo de nuevo.',
  )
  await expect(page.getByRole('alert')).toHaveCount(1)
  await expect(main(page).getByText('Sin terminar', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('Cambio sin guardar')
  await expect(main(page).getByRole('button', { name: 'Guardar avance', exact: true })).toBeVisible()

  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('Cambio sin guardar')
  await expect(main(page).getByRole('button', { name: 'Terminar flete', exact: true })).toBeVisible()
})

test('si reabrir falla, el flete sigue terminado y bloqueado sin perder sus datos', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'flete-cerrado',
      date: '2026-12-14',
      deliveryDate: '2026-12-15',
      freightValue: 1000000,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'Asfalto',
      finished: true,
    }),
  ])
  let failReopen = true
  await page.route('**/trips/flete-cerrado/finished', async (route) => {
    if (route.request().method() === 'PUT' && failReopen) {
      failReopen = false
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'fallo simulado' } }),
      })
      return
    }
    await route.continue()
  })

  await openTripEditor(page, 'flete-cerrado')
  await expect(main(page).getByText('Terminado', { exact: true })).toBeVisible()
  await main(page).getByRole('button', { name: 'Reabrir flete', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '¿Reabrir este flete?' })
  const confirm = dialog.getByRole('button', { name: 'Sí, reabrir flete', exact: true })
  await confirm.click()

  await expect(confirm).toBeEnabled()
  await expect(confirm.locator('i.pi-spinner')).toHaveCount(0)
  await expect(dialog.getByRole('alert')).toContainText(
    'No pudimos reabrir el flete. Inténtalo de nuevo.',
  )
  await expect(page.getByRole('alert')).toHaveCount(1)
  await expect(main(page).getByText('Terminado', { exact: true })).toBeVisible()
  await expect(main(page).getByRole('button', { name: 'Guardar avance', exact: true })).toHaveCount(0)
  await expect(page.getByLabel('Destino', { exact: true })).toBeDisabled()
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('Rancagua')

  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(main(page).getByRole('button', { name: 'Reabrir flete', exact: true })).toBeVisible()
})
