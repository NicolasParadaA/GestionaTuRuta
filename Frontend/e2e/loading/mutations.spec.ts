import { expect, test } from '../fixtures'
import {
  installClock,
  mainRows,
  openCreateExpense,
  openEditExpense,
  openTripEditor,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
} from '../support'
import { deferredGate } from './gates'

/**
 * T1 (S3, S4, S5, S6): cada guardado y eliminación muestra spinner, deshabilita el control en
 * vuelo, evita envíos duplicados y mantiene el diálogo abierto hasta que la API confirma.
 */

const tripExpensesPath = /\/trips\/[^/]+\/expenses$/

/** Mediodía del 15 de junio de 2026 para las pruebas de gastos con fechas de junio. */
const juneNow = new Date(2026, 5, 15, 12, 0, 0)

test('guardar un flete nuevo muestra spinner, deshabilita Guardar avance y no duplica el alta', async ({
  page,
}) => {
  const postGate = deferredGate()
  const expensesGate = deferredGate()
  let postCount = 0
  let expensesPutCount = 0

  await page.route('**/trips', async (route) => {
    if (route.request().method() === 'POST') {
      postCount += 1
      await postGate.promise
    }
    await route.continue()
  })
  await page.route(tripExpensesPath, async (route) => {
    if (route.request().method() === 'PUT') {
      expensesPutCount += 1
      await expensesGate.promise
    }
    await route.continue()
  })

  await page.goto('/fletes/nuevo')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')

  const save = page.getByRole('button', { name: 'Guardar avance' })
  await save.click()

  await expect.poll(() => postCount).toBe(1)
  await expect(save).toBeDisabled()
  await expect(save).toHaveAttribute('aria-busy', 'true')
  await expect(save.locator('i.pi-spinner')).toBeVisible()

  // Un segundo envío del mismo formulario mientras el alta está en vuelo no llama a la API.
  await page.locator('form').evaluate((form) => {
    const element = form as HTMLFormElement
    element.requestSubmit()
    element.requestSubmit()
  })
  expect(postCount).toBe(1)

  postGate.release()
  await expect.poll(() => expensesPutCount).toBe(1)
  await expect(save).toBeDisabled()
  await expect(save).toHaveAttribute('aria-busy', 'true')
  await expect(save.locator('i.pi-spinner')).toBeVisible()

  await page.locator('form').evaluate((form) => {
    const element = form as HTMLFormElement
    element.requestSubmit()
  })
  expect(postCount).toBe(1)
  expect(expensesPutCount).toBe(1)

  expensesGate.release()
  await expect(page).toHaveURL('/fletes')
  expect(postCount).toBe(1)
  expect(expensesPutCount).toBe(1)
  await expect(page.getByRole('listitem')).toHaveCount(1)
})

test('si falla el guardado de gastos de un alta, el reintento actualiza el flete ya creado sin duplicarlo', async ({
  page,
  request,
}) => {
  await installClock(page)
  let postCount = 0
  let updateCount = 0
  let expensesPutCount = 0
  let failExpenses = true

  await page.route(/\/trips$/, async (route) => {
    if (route.request().method() === 'POST') postCount += 1
    await route.continue()
  })
  await page.route(/\/trips\/[^/]+$/, async (route) => {
    if (route.request().method() === 'PUT') updateCount += 1
    await route.continue()
  })
  await page.route(tripExpensesPath, async (route) => {
    if (route.request().method() === 'PUT') {
      expensesPutCount += 1
      if (failExpenses) {
        failExpenses = false
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: { message: 'fallo simulado' } }),
        })
        return
      }
    }
    await route.continue()
  })

  await page.goto('/fletes/nuevo')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')

  const save = page.getByRole('button', { name: 'Guardar avance' })
  await save.click()

  await expect(save).toBeEnabled()
  await expect(page).toHaveURL('/fletes/nuevo')
  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert).toContainText(
    'El flete quedó guardado, pero no pudimos guardar sus gastos. Inténtalo de nuevo.',
  )
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('Rancagua')
  expect(postCount).toBe(1)
  expect(updateCount).toBe(0)
  expect(expensesPutCount).toBe(1)

  // El reintento conserva la identidad ya creada y actualiza ese mismo flete con los campos vigentes.
  await page.getByLabel('Destino', { exact: true }).fill('San Bernardo')
  await save.click()
  await expect(page).toHaveURL('/fletes')

  expect(postCount).toBe(1)
  expect(updateCount).toBe(1)
  expect(expensesPutCount).toBe(2)

  const listResponse = await request.get('/trips')
  expect(listResponse.status()).toBe(200)
  const stored = (await listResponse.json()) as Array<{ destination: string }>
  expect(stored).toHaveLength(1)
  expect(stored[0]?.destination).toBe('San Bernardo')
})

test('guardar un flete editado muestra spinner, deshabilita Guardar avance y no duplica la actualización', async ({
  page,
  request,
}) => {
  const tripId = 'flete-editar-busy'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-06-14',
      deliveryDate: '2026-06-15',
      origin: 'Maipú',
      destination: 'Rancagua',
    }),
  ])
  const updateGate = deferredGate()
  const expensesGate = deferredGate()
  let updateCount = 0
  let expensesPutCount = 0

  await page.route(`**/trips/${tripId}`, async (route) => {
    if (route.request().method() === 'PUT') {
      updateCount += 1
      await updateGate.promise
    }
    await route.continue()
  })
  await page.route(tripExpensesPath, async (route) => {
    if (route.request().method() === 'PUT') {
      expensesPutCount += 1
      await expensesGate.promise
    }
    await route.continue()
  })

  await openTripEditor(page, tripId)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await page.getByLabel('Destino', { exact: true }).fill('San Bernardo')

  const save = page.getByRole('button', { name: 'Guardar avance' })
  await save.click()

  await expect.poll(() => updateCount).toBe(1)
  await expect(save).toBeDisabled()
  await expect(save).toHaveAttribute('aria-busy', 'true')
  await expect(save.locator('i.pi-spinner')).toBeVisible()

  await page.locator('form').evaluate((form) => {
    const element = form as HTMLFormElement
    element.requestSubmit()
    element.requestSubmit()
  })
  expect(updateCount).toBe(1)

  updateGate.release()
  await expect.poll(() => expensesPutCount).toBe(1)
  await expect(save).toBeDisabled()
  await expect(save).toHaveAttribute('aria-busy', 'true')

  expensesGate.release()
  await expect(page).toHaveURL('/fletes')
  expect(updateCount).toBe(1)
  expect(expensesPutCount).toBe(1)

  const stored = await request.get(`/trips/${tripId}`)
  expect(stored.status()).toBe(200)
  const payload = (await stored.json()) as { destination: string }
  expect(payload.destination).toBe('San Bernardo')
})

test('si guardar un flete falla, el formulario conserva los valores y permite reintentar', async ({
  page,
  request,
}) => {
  const tripId = 'flete-reintento'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-06-14',
      deliveryDate: '2026-06-15',
      origin: 'Maipú',
      destination: 'Rancagua',
    }),
  ])
  let failNextUpdate = true
  await page.route(`**/trips/${tripId}`, async (route) => {
    if (route.request().method() === 'PUT' && failNextUpdate) {
      failNextUpdate = false
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'fallo simulado' }),
      })
      return
    }
    await route.continue()
  })

  await openTripEditor(page, tripId)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await page.getByLabel('Destino', { exact: true }).fill('San Bernardo')

  const save = page.getByRole('button', { name: 'Guardar avance' })
  await save.click()

  await expect(save).toBeEnabled()
  await expect(save).not.toHaveAttribute('aria-busy', 'true')
  await expect(save.locator('i.pi-spinner')).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('San Bernardo')
  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert).toContainText(
    'No pudimos guardar el flete. Tus datos siguen en pantalla; inténtalo de nuevo.',
  )

  await save.click()
  await expect(page).toHaveURL('/fletes')
  await expect(alert).toHaveCount(0)

  const stored = await request.get(`/trips/${tripId}`)
  expect(stored.status()).toBe(200)
  const payload = (await stored.json()) as { destination: string }
  expect(payload.destination).toBe('San Bernardo')
})

test('crear un gasto muestra spinner, deshabilita Guardar gasto, no duplica el guardado y cierra al terminar', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'flete-gasto', date: '2026-06-14' }),
  ], undefined, { now: juneNow })
  const saveGate = deferredGate()
  let putCount = 0
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'PUT') {
      putCount += 1
      await saveGate.promise
    }
    await route.continue()
  })

  await page.goto('/gastos')
  const dialog = await openCreateExpense(page)
  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill('2026-06-14')
  await dialog.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Peajes' })
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')

  const save = dialog.getByRole('button', { name: 'Guardar gasto' })
  await save.click()

  await expect.poll(() => putCount).toBe(1)
  await expect(save).toBeDisabled()
  await expect(save).toHaveAttribute('aria-busy', 'true')
  await expect(save.locator('i.pi-spinner')).toBeVisible()
  await expect(dialog).toBeVisible()

  await dialog.locator('form').evaluate((form) => {
    const element = form as HTMLFormElement
    element.requestSubmit()
    element.requestSubmit()
  })
  expect(putCount).toBe(1)

  saveGate.release()
  await expect(dialog).toBeHidden()
  expect(putCount).toBe(1)
  await expect(mainRows(page)).toHaveCount(1)
})

test('editar un gasto muestra spinner, deshabilita Guardar cambios y no duplica el guardado', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(
    page,
    request,
    [seedTrip({ id: 'flete-gasto', date: '2026-06-14' })],
    [
      seedExpense({
        id: 'gasto-editar-busy',
        tripId: 'flete-gasto',
        date: '2026-06-14',
        concept: 'Peaje',
        amount: 4000,
        category: 'toll',
      }),
    ],
    { now: juneNow },
  )
  const saveGate = deferredGate()
  let putCount = 0
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'PUT') {
      putCount += 1
      await saveGate.promise
    }
    await route.continue()
  })

  await page.goto('/gastos')
  const dialog = await openEditExpense(page, 'Peajes')
  await dialog.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Repuestos' })

  const save = dialog.getByRole('button', { name: 'Guardar cambios' })
  await save.click()

  await expect.poll(() => putCount).toBe(1)
  await expect(save).toBeDisabled()
  await expect(save).toHaveAttribute('aria-busy', 'true')
  await expect(save.locator('i.pi-spinner')).toBeVisible()
  await expect(dialog).toBeVisible()

  await dialog.locator('form').evaluate((form) => {
    const element = form as HTMLFormElement
    element.requestSubmit()
    element.requestSubmit()
  })
  expect(putCount).toBe(1)

  saveGate.release()
  await expect(dialog).toBeHidden()
  expect(putCount).toBe(1)
  await expect(mainRows(page).first().getByText('Repuestos', { exact: true })).toBeVisible()
})

test('si guardar un gasto falla, el diálogo muestra el aviso, sigue abierto y lo limpia al reintentar', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'flete-gasto', date: '2026-06-14' }),
  ], undefined, { now: juneNow })
  await page.goto('/gastos')
  let putCount = 0
  let failNextPut = true
  const retryGate = deferredGate()
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'PUT') {
      putCount += 1
      if (failNextPut) {
        failNextPut = false
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'fallo simulado' }),
        })
        return
      }
      await retryGate.promise
    }
    await route.continue()
  })

  const dialog = await openCreateExpense(page)
  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill('2026-06-14')
  await dialog.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Peajes' })
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')

  const save = dialog.getByRole('button', { name: 'Guardar gasto' })
  await save.click()

  await expect(save).toBeEnabled()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('toll')
  const alert = dialog.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert).toHaveText(
    'No pudimos guardar el gasto. Tus datos siguen en pantalla; inténtalo de nuevo.',
  )
  expect(putCount).toBe(1)

  await save.click()
  await expect.poll(() => putCount).toBe(2)
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await expect(save).toBeDisabled()
  await expect(save).toHaveAttribute('aria-busy', 'true')
  await expect(save.locator('i.pi-spinner')).toBeVisible()

  retryGate.release()
  await expect(dialog).toBeHidden()
  await expect(mainRows(page)).toHaveCount(1)
  expect(putCount).toBe(2)
})

test('eliminar un gasto muestra spinner, deshabilita Sí, eliminar gasto y cierra solo al confirmar la API', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(
    page,
    request,
    [seedTrip({ id: 'flete-gasto', date: '2026-06-14' })],
    [
      seedExpense({
        id: 'gasto-borrar-busy',
        tripId: 'flete-gasto',
        date: '2026-06-14',
        concept: 'Peaje',
        amount: 4000,
        category: 'toll',
      }),
    ],
    { now: juneNow },
  )
  const deleteGate = deferredGate()
  let putCount = 0
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'PUT') {
      putCount += 1
      await deleteGate.promise
    }
    await route.continue()
  })

  await page.goto('/gastos')
  const edit = await openEditExpense(page, 'Peajes')
  await edit.getByRole('button', { name: 'Eliminar gasto' }).click()
  const confirmation = page.getByRole('dialog', { name: '¿Eliminar gasto «Peajes»?' })
  await expect(confirmation).toBeVisible()

  const confirm = confirmation.getByRole('button', { name: 'Sí, eliminar gasto' })
  await confirm.click()

  await expect.poll(() => putCount).toBe(1)
  await expect(confirm).toBeDisabled()
  await expect(confirm).toHaveAttribute('aria-busy', 'true')
  await expect(confirm.locator('i.pi-spinner')).toBeVisible()
  await expect(confirmation).toBeVisible()

  await confirm.evaluate((button) => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  expect(putCount).toBe(1)

  deleteGate.release()
  await expect(confirmation).toBeHidden()
  expect(putCount).toBe(1)
  await expect(mainRows(page)).toHaveCount(0)
})

test('si eliminar un gasto falla, el diálogo muestra el aviso, sigue abierto y el reintento no duplica el borrado', async ({
  page,
  request,
}) => {
  await installClock(page)
  await seedApiTripsWithExpenses(
    page,
    request,
    [seedTrip({ id: 'flete-gasto', date: '2026-06-14' })],
    [
      seedExpense({
        id: 'gasto-borrar-error',
        tripId: 'flete-gasto',
        date: '2026-06-14',
        concept: 'Peaje',
        amount: 4000,
        category: 'toll',
      }),
    ],
    { now: juneNow },
  )
  let putCount = 0
  let failNextPut = true
  const retryGate = deferredGate()
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'PUT') {
      putCount += 1
      if (failNextPut) {
        failNextPut = false
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: { message: 'fallo simulado' } }),
        })
        return
      }
      await retryGate.promise
    }
    await route.continue()
  })

  await page.goto('/gastos')
  const edit = await openEditExpense(page, 'Peajes')
  await edit.getByRole('button', { name: 'Eliminar gasto' }).click()
  const confirmation = page.getByRole('dialog', { name: '¿Eliminar gasto «Peajes»?' })
  await expect(confirmation).toBeVisible()
  const confirm = confirmation.getByRole('button', { name: 'Sí, eliminar gasto' })

  await confirm.click()
  await expect(confirm).toBeEnabled()
  await expect(confirm).not.toHaveAttribute('aria-busy', 'true')
  await expect(confirm.locator('i.pi-spinner')).toHaveCount(0)
  await expect(confirmation).toBeVisible()
  const alert = confirmation.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert).toHaveText('No pudimos eliminar el gasto. Inténtalo de nuevo.')
  await expect(mainRows(page)).toHaveCount(1)
  expect(putCount).toBe(1)

  // El reintento limpia el error al empezar, vuelve a quedar ocupado y no duplica el PUT.
  await confirm.click()
  await expect.poll(() => putCount).toBe(2)
  await expect(confirmation.getByRole('alert')).toHaveCount(0)
  await expect(confirm).toBeDisabled()
  await expect(confirm).toHaveAttribute('aria-busy', 'true')
  await expect(confirm.locator('i.pi-spinner')).toBeVisible()
  await expect(confirmation).toBeVisible()

  await confirm.evaluate((button) => {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  expect(putCount).toBe(2)

  retryGate.release()
  await expect(confirmation).toBeHidden()
  await expect(mainRows(page)).toHaveCount(0)
  expect(putCount).toBe(2)

  const storedResponse = await request.get('/expenses')
  expect(storedResponse.status()).toBe(200)
  expect(await storedResponse.json()).toEqual([])
})

test('si terminar un flete falla, el editor muestra el aviso, mantiene el diálogo abierto y el reintento lo limpia', async ({
  page,
  request,
}) => {
  const tripId = 'flete-terminar-error'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-06-14',
      deliveryDate: '2026-06-15',
      freightValue: 1000000,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'ca-24 Asfalto',
    }),
  ])
  let finishCount = 0
  let failFinish = true
  const retryGate = deferredGate()
  await page.route(`**/trips/${tripId}/finished`, async (route) => {
    if (route.request().method() === 'PUT') {
      finishCount += 1
      if (failFinish) {
        failFinish = false
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: { message: 'fallo simulado' } }),
        })
        return
      }
      await retryGate.promise
    }
    await route.continue()
  })

  await openTripEditor(page, tripId)
  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  const confirm = dialog.getByRole('button', { name: 'Sí, terminar flete', exact: true })
  await confirm.click()

  await expect(confirm).toBeEnabled()
  await expect(dialog).toBeVisible()
  const alert = dialog.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert).toHaveText('No pudimos terminar el flete. Inténtalo de nuevo.')
  await expect(page.getByRole('main').getByText('Sin terminar', { exact: true })).toBeVisible()
  expect(finishCount).toBe(1)

  await confirm.click()
  await expect.poll(() => finishCount).toBe(2)
  await expect(dialog.getByRole('alert')).toHaveCount(0)
  await expect(confirm).toBeDisabled()
  await expect(confirm).toHaveAttribute('aria-busy', 'true')
  await expect(confirm.locator('i.pi-spinner')).toBeVisible()

  retryGate.release()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('main').getByText('Terminado', { exact: true })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(finishCount).toBe(2)
})

test('si reabrir un flete falla, el editor muestra el aviso y conserva el estado terminado hasta reintentar', async ({
  page,
  request,
}) => {
  const tripId = 'flete-reabrir-error'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-06-14',
      deliveryDate: '2026-06-15',
      freightValue: 1000000,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'ca-24 Asfalto',
      finished: true,
    }),
  ])
  let failReopen = true
  let reopenCount = 0
  await page.route(`**/trips/${tripId}/finished`, async (route) => {
    if (route.request().method() === 'PUT') {
      reopenCount += 1
      if (failReopen) {
        failReopen = false
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ error: { message: 'fallo simulado' } }),
        })
        return
      }
    }
    await route.continue()
  })

  await openTripEditor(page, tripId)
  await page.getByRole('button', { name: 'Reabrir flete', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '¿Reabrir este flete?' })
  const confirm = dialog.getByRole('button', { name: 'Sí, reabrir flete', exact: true })
  await confirm.click()

  await expect(confirm).toBeEnabled()
  await expect(dialog).toBeVisible()
  const alert = dialog.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert).toHaveText('No pudimos reabrir el flete. Inténtalo de nuevo.')
  await expect(page.getByRole('main').getByText('Terminado', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Destino', { exact: true })).toBeDisabled()
  expect(reopenCount).toBe(1)

  await confirm.click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('main').getByText('Sin terminar', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Destino', { exact: true })).toBeEnabled()
  expect(reopenCount).toBe(2)
})

test('un alta cuya respuesta se pierde se reintenta sin duplicar el flete', async ({
  page,
  request,
}) => {
  await installClock(page)
  let postCount = 0
  const postedIds: string[] = []
  let loseFirstResponse = true
  const syncReadGate = deferredGate()
  await page.route(/\/trips$/, async (route) => {
    if (route.request().method() === 'POST') {
      postCount += 1
      const payload = route.request().postDataJSON() as { id: string }
      postedIds.push(payload.id)
      if (loseFirstResponse) {
        loseFirstResponse = false
        await route.fetch()
        await route.abort('failed')
        return
      }
    }
    await route.continue()
  })
  await page.route(/\/trips\/[^/]+$/, async (route) => {
    if (route.request().method() === 'GET') await syncReadGate.promise
    await route.continue()
  })

  await page.goto('/fletes/nuevo')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  const save = page.getByRole('button', { name: 'Guardar avance' })
  await save.click()

  // La respuesta perdida se resuelve como guardado optimista local con su cola pendiente.
  await expect(page).toHaveURL('/fletes')
  await expect(page.getByRole('alert')).toHaveCount(0)
  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Maipú → Rancagua')
  await expect(rows.first()).toContainText('Pendiente de sincronizar')
  expect(postCount).toBe(1)
  expect(postedIds).toHaveLength(1)

  const afterCreate = await request.get('/trips')
  expect(afterCreate.status()).toBe(200)
  expect((await afterCreate.json()) as unknown[]).toHaveLength(1)

  // Al reanudar la sincronización se reconoce el alta ya aplicada y no se duplica.
  syncReadGate.release()
  await expect(rows.first()).not.toContainText('Pendiente de sincronizar')
  await expect(
    page.getByRole('status').filter({ hasText: 'pendiente de sincronizar' }),
  ).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: 'Conflicto de sincronización' })).toHaveCount(0)

  const storedResponse = await request.get('/trips')
  expect(storedResponse.status()).toBe(200)
  const stored = (await storedResponse.json()) as Array<{ destination: string }>
  expect(stored).toHaveLength(1)
  expect(stored[0]?.destination).toBe('Rancagua')
  expect(new Set(postedIds).size).toBe(1)
  expect(postCount).toBeGreaterThanOrEqual(1)
})
