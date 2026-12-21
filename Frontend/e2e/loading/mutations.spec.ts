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
          status: 500,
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
      origin: 'Maipú',
      destination: 'Rancagua',
    }),
  ])
  let failNextUpdate = true
  await page.route(`**/trips/${tripId}`, async (route) => {
    if (route.request().method() === 'PUT' && failNextUpdate) {
      failNextUpdate = false
      await route.fulfill({
        status: 500,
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

  await save.click()
  await expect(page).toHaveURL('/fletes')

  const stored = await request.get(`/trips/${tripId}`)
  expect(stored.status()).toBe(200)
  const payload = (await stored.json()) as { destination: string }
  expect(payload.destination).toBe('San Bernardo')
})

test('crear un gasto muestra spinner, deshabilita Guardar gasto, no duplica el guardado y cierra al terminar', async ({
  page,
}) => {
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
  await dialog.getByLabel('Concepto del gasto', { exact: true }).fill('Peaje')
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
    [],
    [
      seedExpense({
        id: 'gasto-editar-busy',
        tripId: null,
        date: '2026-06-14',
        concept: 'Peaje',
        amount: 4000,
        category: 'toll',
      }),
    ],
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
  const dialog = await openEditExpense(page, 'Peaje')
  await dialog.getByLabel('Concepto del gasto', { exact: true }).fill('Peaje Ruta 5')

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
  await expect(mainRows(page).first().getByText('Peaje Ruta 5', { exact: true })).toBeVisible()
})

test('si guardar un gasto falla, el diálogo sigue abierto y permite reintentar', async ({
  page,
}) => {
  await installClock(page)
  await page.goto('/gastos')
  let failNextPut = true
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'PUT' && failNextPut) {
      failNextPut = false
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'fallo simulado' }),
      })
      return
    }
    await route.continue()
  })

  const dialog = await openCreateExpense(page)
  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill('2026-06-14')
  await dialog.getByLabel('Concepto del gasto', { exact: true }).fill('Peaje')
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')

  const save = dialog.getByRole('button', { name: 'Guardar gasto' })
  await save.click()

  await expect(save).toBeEnabled()
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Peaje')

  await save.click()
  await expect(dialog).toBeHidden()
  await expect(mainRows(page)).toHaveCount(1)
})

test('eliminar un gasto muestra spinner, deshabilita Sí, eliminar gasto y cierra solo al confirmar la API', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(
    page,
    request,
    [],
    [
      seedExpense({
        id: 'gasto-borrar-busy',
        tripId: null,
        date: '2026-06-14',
        concept: 'Peaje',
        amount: 4000,
        category: 'toll',
      }),
    ],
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
  const edit = await openEditExpense(page, 'Peaje')
  await edit.getByRole('button', { name: 'Eliminar gasto' }).click()
  const confirmation = page.getByRole('dialog', { name: '¿Eliminar gasto «Peaje»?' })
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
