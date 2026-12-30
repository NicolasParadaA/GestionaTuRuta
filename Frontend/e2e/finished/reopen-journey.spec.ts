import { expect, test, type Page } from '../fixtures'
import {
  group,
  mainRows,
  openTripCard,
  openTripEditor,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
  selectTripStep,
} from '../support'

/**
 * S1 — recorrido aislado de reabrir un flete, caso a caso hasta los bordes.
 *
 * Cubre el ciclo terminado → reabrir → rojo «Sin terminar» editable → guardar → terminar de
 * nuevo, incluyendo cancelar/fallar reabrir, terminar con cambios sin guardar, fallar terminar
 * sin perder lo escrito, fletes terminados con llegada o datos faltantes, un flete abierto con
 * llegada que no es «Completado», persistencia tras recargar, contrato de la API con `finished`
 * y 409, y la papelera conservando la ubicación del flete terminado.
 */

const main = (page: Page) => page.getByRole('main')

const fullSeed = {
  id: 'reabrir-ciclo',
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
  arrival: '12:30',
  fuelLoads: [
    { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000, paymentMethod: 'cash' as const },
  ],
}

const cycleExpense = seedExpense({
  id: 'gasto-1',
  tripId: 'reabrir-ciclo',
  date: '2026-12-14',
  concept: 'Peaje',
  amount: 18400,
  category: 'toll',
})

test('recorrido completo: terminado → reabrir rojo editable → guardar cambios → terminar persiste y queda solo en Fletes terminados', async ({
  page,
  request,
}) => {
  test.setTimeout(180000)
  await page.setViewportSize({ width: 1440, height: 900 })
  // El helper siembra primero el flete y luego sus gastos; por eso se crea abierto y se termina
  // por la API después de sembrar el gasto, ya que un flete terminado rechaza escrituras con 409.
  await seedApiTripsWithExpenses(
    page,
    request,
    [seedTrip(fullSeed)],
    [cycleExpense],
  )
  const finishSeed = await request.put('/trips/reabrir-ciclo/finished', {
    data: { finished: true },
  })
  expect(finishSeed.status()).toBe(200)

  await page.goto('/fletes/terminados')
  const finishedRow = mainRows(page).filter({ hasText: 'Maipú → Rancagua' })
  await expect(finishedRow).toHaveCount(1)
  await expect(finishedRow.getByText('Completado', { exact: true })).toBeVisible()
  await expect(finishedRow.getByText('Terminado', { exact: true })).toBeVisible()

  await finishedRow.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL('/fletes/reabrir-ciclo/editar')
  await expect(main(page).getByText('Completado', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Terminado', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Destino', { exact: true })).toBeDisabled()
  await selectTripStep(page, 'Gastos del flete')
  await expect(
    group(page, 'Gasto 1').getByLabel('Categoría del gasto', { exact: true }),
  ).toBeDisabled()

  // Cancelar la reapertura mantiene el bloqueo.
  await main(page).getByRole('button', { name: 'Reabrir flete', exact: true }).click()
  const cancelDialog = page.getByRole('dialog', { name: '¿Reabrir este flete?' })
  await expect(cancelDialog).toBeVisible()
  await cancelDialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(cancelDialog).toBeHidden()
  await expect(main(page).getByText('Terminado', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Destino', { exact: true })).toBeDisabled()

  // Un fallo al reabrir deja el flete terminado y bloqueado; el reintento sí lo reabre.
  let failReopen = true
  await page.route('**/trips/reabrir-ciclo/finished', async (route) => {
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
  await main(page).getByRole('button', { name: 'Reabrir flete', exact: true }).click()
  const failedDialog = page.getByRole('dialog', { name: '¿Reabrir este flete?' })
  await failedDialog.getByRole('button', { name: 'Sí, reabrir flete', exact: true }).click()
  await expect(failedDialog.getByRole('alert')).toContainText(
    'No pudimos reabrir el flete. Inténtalo de nuevo.',
  )
  await expect(main(page).getByText('Terminado', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Destino', { exact: true })).toBeDisabled()
  const stillFinished = (await (await request.get('/trips/reabrir-ciclo')).json()) as {
    finished: boolean
  }
  expect(stillFinished.finished).toBe(true)

  await failedDialog.getByRole('button', { name: 'Sí, reabrir flete', exact: true }).click()
  await expect(failedDialog).toBeHidden()
  await expect(main(page).getByText('Sin terminar', { exact: true })).toBeVisible()
  await expect(main(page).getByText('En ruta', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Completado', { exact: true })).toHaveCount(0)

  // Queda editable: datos y gastos.
  await selectTripStep(page, 'Datos del flete')
  await expect(page.getByLabel('Destino', { exact: true })).toBeEnabled()
  await expect(page.getByLabel('Hora de llegada', { exact: true })).toBeEnabled()
  await page.getByLabel('Destino', { exact: true }).fill('San Bernardo')
  await page.getByLabel('Hora de llegada', { exact: true }).fill('13:15')
  await selectTripStep(page, 'Gastos del flete')
  const expense = group(page, 'Gasto 1')
  await expect(expense.getByLabel('Categoría del gasto', { exact: true })).toBeEnabled()
  await expense.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Repuestos' })
  await expense.getByLabel(/Monto del gasto/).fill('25000')
  await main(page).getByRole('button', { name: 'Guardar avance', exact: true }).click()

  await expect(page).toHaveURL('/fletes')
  const pendingRow = mainRows(page).filter({ hasText: 'Maipú → San Bernardo' })
  await expect(pendingRow).toHaveCount(1)
  await expect(pendingRow.getByText('En ruta', { exact: true })).toBeVisible()
  await expect(pendingRow.getByText('Sin terminar', { exact: true })).toBeVisible()
  await expect(pendingRow.getByText('Completado', { exact: true })).toHaveCount(0)

  // Persistencia tras recargar y al reabrir el editor.
  await page.reload()
  await expect(mainRows(page).filter({ hasText: 'Maipú → San Bernardo' })).toHaveCount(1)
  await openTripEditor(page, 'reabrir-ciclo')
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('San Bernardo')
  await expect(page.getByLabel('Hora de llegada', { exact: true })).toHaveValue('13:15')
  await selectTripStep(page, 'Gastos del flete')
  await expect(
    group(page, 'Gasto 1').getByLabel('Categoría del gasto', { exact: true }),
  ).toHaveValue('parts')
  await expect(group(page, 'Gasto 1').getByLabel(/Monto del gasto/)).toHaveValue('25.000')

  // Terminar directamente con cambios sin guardar los persiste y vuelve al bloqueo.
  await selectTripStep(page, 'Datos del flete')
  await page.getByLabel('Destino', { exact: true }).fill('Rengo')
  await selectTripStep(page, 'Gastos del flete')
  await group(page, 'Gasto 1').getByLabel(/Monto del gasto/).fill('27000')
  await main(page).getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const finishDialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await finishDialog.getByRole('button', { name: 'Sí, terminar flete', exact: true }).click()
  await expect(finishDialog).toBeHidden()
  await expect(main(page).getByText('Terminado', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Completado', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Destino', { exact: true })).toBeDisabled()

  const stored = (await (await request.get('/trips/reabrir-ciclo')).json()) as {
    finished: boolean
    destination: string
    arrival: string
  }
  expect(stored.finished).toBe(true)
  expect(stored.destination).toBe('Rengo')
  expect(stored.arrival).toBe('13:15')
  const storedExpenses = (await (await request.get('/expenses')).json()) as Array<{
    tripId: string
    category: string
    amount: number | null
  }>
  expect(storedExpenses.find((item) => item.tripId === 'reabrir-ciclo')).toMatchObject({
    category: 'parts',
    amount: 27000,
  })

  // La API bloquea cambios del flete y sus gastos con 409 mientras está terminado.
  const rejectedTrip = await request.put('/trips/reabrir-ciclo', {
    data: { ...stored, destination: 'Otro destino' },
  })
  expect(rejectedTrip.status()).toBe(409)
  expect(await rejectedTrip.json()).toEqual({ error: { message: 'Trip is finished' } })
  const rejectedTripExpenses = await request.put('/trips/reabrir-ciclo/expenses', {
    data: { expenses: [] },
  })
  expect(rejectedTripExpenses.status()).toBe(409)
  expect(await rejectedTripExpenses.json()).toEqual({ error: { message: 'Trip is finished' } })

  // Solo aparece en Fletes terminados; la pantalla principal queda sin pendientes.
  await page.goto('/fletes')
  await expect(mainRows(page)).toHaveCount(0)
  await expect(main(page).getByText('No hay fletes sin terminar', { exact: true })).toBeVisible()
  await page.goto('/fletes/terminados')
  const finishedAgain = mainRows(page).filter({ hasText: 'Maipú → Rengo' })
  await expect(finishedAgain).toHaveCount(1)
  await expect(finishedAgain.getByText('Completado', { exact: true })).toBeVisible()
})

test('si terminar falla tras guardar, el flete sigue rojo y editable, conserva los cambios y el reintento termina', async ({
  page,
  request,
}) => {
  test.setTimeout(180000)
  const tripId = 'fallo-terminar'
  await seedApiTripsWithExpenses(
    page,
    request,
    [seedTrip({ ...fullSeed, id: tripId, origin: 'Maipú', destination: 'Rancagua' })],
    [
      seedExpense({
        id: 'gasto-fallo',
        tripId,
        date: '2026-12-14',
        concept: 'Peaje',
        amount: 10000,
        category: 'toll',
      }),
    ],
  )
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

  await page.setViewportSize({ width: 1440, height: 900 })
  await openTripEditor(page, tripId)
  await page.getByLabel('Destino', { exact: true }).fill('Talca')
  await page.getByLabel('Observaciones', { exact: true }).fill('Cambio sin guardar')
  await selectTripStep(page, 'Gastos del flete')
  await group(page, 'Gasto 1').getByLabel(/Monto del gasto/).fill('30000')
  await main(page).getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  const confirm = dialog.getByRole('button', { name: 'Sí, terminar flete', exact: true })
  await confirm.click()

  await expect(confirm).toBeEnabled()
  await expect(dialog.getByRole('alert')).toContainText(
    'No pudimos terminar el flete. Inténtalo de nuevo.',
  )
  await expect(dialog).toBeVisible()
  await expect(main(page).getByText('Sin terminar', { exact: true })).toBeVisible()
  await expect(main(page).getByText('En ruta', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Completado', { exact: true })).toHaveCount(0)

  const storedAfterFailure = (await (await request.get(`/trips/${tripId}`)).json()) as {
    finished: boolean
    destination: string
    notes: string
  }
  expect(storedAfterFailure.finished).toBe(false)
  expect(storedAfterFailure.destination).toBe('Talca')
  expect(storedAfterFailure.notes).toBe('Cambio sin guardar')

  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dialog).toBeHidden()
  await selectTripStep(page, 'Datos del flete')
  await expect(page.getByLabel('Destino', { exact: true })).toBeEnabled()
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('Talca')
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue('Cambio sin guardar')
  await selectTripStep(page, 'Gastos del flete')
  await expect(group(page, 'Gasto 1').getByLabel(/Monto del gasto/)).toHaveValue('30000')

  await main(page).getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const retryDialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await retryDialog.getByRole('button', { name: 'Sí, terminar flete', exact: true }).click()
  await expect(retryDialog).toBeHidden()
  await expect(main(page).getByText('Terminado', { exact: true })).toBeVisible()
  const storedAfterRetry = (await (await request.get(`/trips/${tripId}`)).json()) as {
    finished: boolean
    destination: string
  }
  expect(storedAfterRetry.finished).toBe(true)
  expect(storedAfterRetry.destination).toBe('Talca')
})

test('bordes de estado: terminado con llegada, terminado con datos faltantes y abierto con llegada', async ({
  page,
  request,
}) => {
  test.setTimeout(180000)
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      ...fullSeed,
      id: 'terminado-con-llegada',
      origin: 'FinLlegada',
      destination: 'Sur',
      arrival: '11:30',
      fuelLoads: [],
      finished: true,
    }),
    seedTrip({
      id: 'terminado-sin-datos',
      date: '2026-12-13',
      deliveryDate: '2026-12-14',
      freightValue: 1000000,
      origin: 'FinSinDatos',
      destination: 'Norte',
      product: '',
      finished: true,
    }),
    seedTrip({
      id: 'abierto-con-llegada',
      date: '2026-12-12',
      origin: 'AbiertoLegacy',
      destination: 'Sur',
      product: 'Asfalto',
      arrival: '12:00',
    }),
  ])

  await page.goto('/fletes')
  const legacyRow = mainRows(page).filter({ hasText: 'AbiertoLegacy → Sur' })
  await expect(legacyRow).toHaveCount(1)
  await expect(legacyRow.getByText('En ruta', { exact: true })).toBeVisible()
  await expect(legacyRow.getByText('Sin terminar', { exact: true })).toBeVisible()
  await expect(legacyRow.getByText('Completado', { exact: true })).toHaveCount(0)
  await expect(mainRows(page).filter({ hasText: 'FinLlegada → Sur' })).toHaveCount(0)
  await expect(mainRows(page).filter({ hasText: 'FinSinDatos → Norte' })).toHaveCount(0)

  await page.goto('/fletes/terminados')
  const finishedWithArrival = mainRows(page).filter({ hasText: 'FinLlegada → Sur' })
  await expect(finishedWithArrival).toHaveCount(1)
  await expect(finishedWithArrival.getByText('Completado', { exact: true })).toBeVisible()
  await expect(finishedWithArrival.getByText('Terminado', { exact: true })).toBeVisible()
  const finishedMissingFields = mainRows(page).filter({ hasText: 'FinSinDatos → Norte' })
  await expect(finishedMissingFields).toHaveCount(1)
  await expect(finishedMissingFields.getByText('Completado', { exact: true })).toBeVisible()

  // Reabrir el terminado con llegada lo deja En ruta (no Completado) y conserva la llegada editable.
  await openTripEditor(page, 'terminado-con-llegada')
  await expect(main(page).getByText('Completado', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Hora de llegada', { exact: true })).toHaveValue('11:30')
  await expect(page.getByLabel('Hora de llegada', { exact: true })).toBeDisabled()
  await main(page).getByRole('button', { name: 'Reabrir flete', exact: true }).click()
  await page
    .getByRole('dialog', { name: '¿Reabrir este flete?' })
    .getByRole('button', { name: 'Sí, reabrir flete', exact: true })
    .click()
  await expect(page.getByRole('dialog', { name: '¿Reabrir este flete?' })).toBeHidden()
  await expect(main(page).getByText('En ruta', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Sin terminar', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Completado', { exact: true })).toHaveCount(0)
  await expect(page.getByLabel('Hora de llegada', { exact: true })).toBeEnabled()
  await expect(page.getByLabel('Hora de llegada', { exact: true })).toHaveValue('11:30')

  // Reabrir el terminado sin producto lo deja en borrador rojo, no Completado.
  await openTripEditor(page, 'terminado-sin-datos')
  await expect(main(page).getByText('Completado', { exact: true })).toBeVisible()
  await main(page).getByRole('button', { name: 'Reabrir flete', exact: true }).click()
  await page
    .getByRole('dialog', { name: '¿Reabrir este flete?' })
    .getByRole('button', { name: 'Sí, reabrir flete', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '¿Reabrir este flete?' })).toBeHidden()
  await expect(main(page).getByText('En borrador', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Sin terminar', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Completado', { exact: true })).toHaveCount(0)

  // El flete abierto legado con llegada tampoco es Completado en el editor.
  await openTripEditor(page, 'abierto-con-llegada')
  await expect(main(page).getByText('En ruta', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Sin terminar', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Completado', { exact: true })).toHaveCount(0)
  await expect(page.getByLabel('Hora de llegada', { exact: true })).toHaveValue('12:00')
})

test('la API alterna finished true/false, rechaza cambios con 409 al terminar y permite editar tras reabrir', async ({
  page,
  request,
}) => {
  test.setTimeout(120000)
  const tripId = 'api-finished'
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        ...fullSeed,
        id: tripId,
        fuelLoads: [],
        origin: 'ApiOrigen',
        destination: 'ApiDestino',
      }),
    ],
    [
      seedExpense({
        id: 'gasto-api',
        tripId,
        date: '2026-12-14',
        concept: 'Peaje',
        amount: 2000,
        category: 'toll',
      }),
    ],
  )

  const initial = (await (await request.get(`/trips/${tripId}`)).json()) as {
    finished: boolean
    destination: string
  }
  expect(initial.finished).toBe(false)

  const finishResponse = await request.put(`/trips/${tripId}/finished`, {
    data: { finished: true },
  })
  expect(finishResponse.status()).toBe(200)
  expect(((await finishResponse.json()) as { finished: boolean }).finished).toBe(true)

  const lockedTrip = await request.put(`/trips/${tripId}`, {
    data: { ...initial, destination: 'No permitido', updatedAt: new Date().toISOString() },
  })
  expect(lockedTrip.status()).toBe(409)
  expect(await lockedTrip.json()).toEqual({ error: { message: 'Trip is finished' } })

  const allExpensesResponse = await request.get('/expenses')
  expect(allExpensesResponse.status()).toBe(200)
  const allExpenses = await allExpensesResponse.json()
  const lockedExpenses = await request.put('/expenses', {
    data: { expenses: allExpenses, removed: [] },
  })
  expect(lockedExpenses.status()).toBe(409)
  expect(await lockedExpenses.json()).toEqual({ error: { message: 'Trip is finished' } })

  const reopenResponse = await request.put(`/trips/${tripId}/finished`, {
    data: { finished: false },
  })
  expect(reopenResponse.status()).toBe(200)
  expect(((await reopenResponse.json()) as { finished: boolean }).finished).toBe(false)

  const editable = await request.put(`/trips/${tripId}`, {
    data: {
      ...initial,
      destination: 'ApiEditado',
      updatedAt: new Date().toISOString(),
    },
  })
  expect(editable.status()).toBe(200)
  expect(await editable.json()).toMatchObject({
    finished: false,
    destination: 'ApiEditado',
  })
})

test('un flete terminado eliminado va a la papelera y al restaurarlo vuelve a Fletes terminados, no a pendientes', async ({
  page,
  request,
}) => {
  test.setTimeout(180000)
  const tripId = 'terminado-papelera'
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        ...fullSeed,
        id: tripId,
        origin: 'PapeleraFin',
        destination: 'Sur',
        fuelLoads: [],
      }),
    ],
    [
      seedExpense({
        id: 'gasto-papelera-fin',
        tripId,
        date: '2026-12-14',
        concept: 'Peaje',
        amount: 1500,
        category: 'toll',
      }),
    ],
  )
  const finishSeed = await request.put(`/trips/${tripId}/finished`, {
    data: { finished: true },
  })
  expect(finishSeed.status()).toBe(200)

  await page.goto('/fletes/terminados')
  const row = mainRows(page).filter({ hasText: 'PapeleraFin → Sur' })
  await openTripCard(row)
  await row.getByRole('button', { name: 'Eliminar', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '¿Eliminar este flete?' })
  await dialog.getByRole('button', { name: 'Sí, eliminar flete', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(mainRows(page)).toHaveCount(0)
  await expect(
    page.getByRole('main').getByText('No hay fletes terminados', { exact: true }),
  ).toBeVisible()

  await page.goto('/fletes/papelera')
  const trashed = mainRows(page).filter({ hasText: 'PapeleraFin → Sur' })
  await expect(trashed).toHaveCount(1)
  await trashed.getByRole('button', { name: 'Restaurar', exact: true }).click()
  await expect(trashed).toHaveCount(0)

  const stored = (await (await request.get(`/trips/${tripId}`)).json()) as {
    finished: boolean
  }
  expect(stored.finished).toBe(true)

  await page.goto('/fletes')
  await expect(mainRows(page).filter({ hasText: 'PapeleraFin → Sur' })).toHaveCount(0)
  await page.goto('/fletes/terminados')
  await expect(mainRows(page).filter({ hasText: 'PapeleraFin → Sur' })).toHaveCount(1)
})
