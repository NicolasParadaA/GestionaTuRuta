import { expect, test, type APIRequestContext } from '../fixtures'
import {
  mainRows,
  openCreateExpense,
  openEditExpense,
  selectTripTab,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
} from '../support'

/**
 * S3/S12 — «Pasajes» y descripción obligatoria de «Otros».
 *
 * Cubre que «Pasajes» es una categoría normal entre Alimentación y Otros (se guarda, muestra y
 * busca), que «Otros» muestra un campo obligatorio de 1-120 caracteres que no se sobrescribe
 * mientras falte e impide guardar tanto desde el modal como desde el editor del flete, que la
 * descripción se recorta al guardar y se busca, que un «Otros» histórico vacío se ve como «Sin
 * descripción» y exige completarse al editarlo, y que la API rechaza un «Otros» sin descripción.
 */

const tripId = 'flete-categorias'
const tripDate = '2026-12-14'
const descriptionInput = 'Descripción del gasto Otros'

async function readExpenses(request: APIRequestContext): Promise<
  readonly {
    id: string
    tripId: string
    category: string
    concept: string
    amount: number | null
  }[]
> {
  const response = await request.get('/expenses')
  expect(response.status()).toBe(200)
  return (await response.json()) as readonly {
    id: string
    tripId: string
    category: string
    concept: string
    amount: number | null
  }[]
}

test('Pasajes se guarda y se busca como categoría normal; Otros exige y recorta su descripción en el modal', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: tripDate,
      deliveryDate: tripDate,
      origin: 'Maipú',
      destination: 'Rancagua',
    }),
  ])
  await page.goto('/gastos')

  let dialog = await openCreateExpense(page)
  const category = dialog.getByLabel('Categoría del gasto', { exact: true })
  await category.selectOption({ label: 'Pasajes' })
  await expect(dialog.getByLabel(descriptionInput, { exact: true })).toHaveCount(0)
  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill(tripDate)
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('5200')
  await dialog.getByRole('button', { name: 'Guardar gasto', exact: true }).click()
  await expect(dialog).toBeHidden()

  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first().getByText('Pasajes', { exact: true })).toBeVisible()
  await expect(
    rows.first().getByText('14-12-2026 · Maipú → Rancagua', { exact: true }),
  ).toBeVisible()
  await expect(rows.first().getByText('$5.200', { exact: true })).toBeVisible()
  expect(await readExpenses(request)).toMatchObject([
    { tripId, category: 'fares', concept: '', amount: 5200 },
  ])

  const search = page.getByLabel('Categoría', { exact: true })
  await search.fill('pasajes')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Pasajes')
  await search.fill('no-existe')
  await expect(
    page.getByRole('status').filter({
      hasText: 'No hay movimientos que coincidan con este filtro.',
    }),
  ).toBeVisible()
  await search.fill('')
  await expect(rows).toHaveCount(1)

  dialog = await openCreateExpense(page)
  const newCategory = dialog.getByLabel('Categoría del gasto', { exact: true })
  await expect(newCategory).toHaveValue('')
  await expect(newCategory.locator('option:checked')).toHaveText('Selecciona una categoría')
  await expect(newCategory.locator('option').first()).toBeDisabled()
  await expect(dialog.getByLabel(descriptionInput, { exact: true })).toHaveCount(0)
  await newCategory.selectOption({ label: 'Otros' })
  const description = dialog.getByLabel(descriptionInput, { exact: true })
  await expect(description).toBeVisible()
  await expect(description).toHaveAttribute('maxlength', '120')
  await expect(dialog.getByText('De 1 a 120 caracteres.', { exact: true })).toBeVisible()
  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill(tripDate)
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('7000')
  await dialog.getByRole('button', { name: 'Guardar gasto', exact: true }).click()
  await expect(dialog).toBeVisible()
  await expect(
    dialog
      .getByRole('alert')
      .filter({ hasText: 'Completa la descripción del gasto Otros' })
      .first(),
  ).toBeVisible()
  await expect(description).toHaveAttribute('aria-invalid', 'true')
  expect(await readExpenses(request)).toHaveLength(1)

  await description.fill('  Estacionamiento central  ')
  await expect(description).not.toHaveAttribute('aria-invalid', 'true')
  await dialog.getByRole('button', { name: 'Guardar gasto', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(rows).toHaveCount(2)
  const otherRow = rows.filter({ hasText: 'Estacionamiento central' })
  await expect(otherRow).toHaveCount(1)
  await expect(otherRow).toContainText('$7.000')
  const stored = await readExpenses(request)
  expect(stored).toHaveLength(2)
  expect(stored.find((expense) => expense.category === 'other')).toMatchObject({
    tripId,
    category: 'other',
    concept: 'Estacionamiento central',
    amount: 7000,
  })

  await search.fill('estacionamiento')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Estacionamiento central')
  await search.fill('otros')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Estacionamiento central')
  await search.fill('pasajes')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Pasajes')
  await search.fill('')

  const rejected = await request.put('/expenses', {
    data: {
      expenses: [
        {
          id: 'otro-sin-descripcion',
          tripId,
          date: tripDate,
          concept: '   ',
          amount: 1000,
          category: 'other',
          needsReview: false,
        },
      ],
      removed: [],
    },
  })
  expect(rejected.status()).toBe(400)
  expect(await rejected.json()).toEqual({ error: { message: 'Invalid expense' } })
  expect(await readExpenses(request)).toHaveLength(2)
})

test('un Otros histórico sin descripción se muestra como Sin descripción y exige completarlo al editar', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: tripId,
        date: tripDate,
        deliveryDate: tripDate,
        origin: 'Maipú',
        destination: 'Rancagua',
      }),
    ],
    [
      seedExpense({
        id: 'otro-historico',
        tripId,
        date: tripDate,
        concept: 'Descripción previa',
        amount: 9000,
        category: 'other',
      }),
    ],
  )

  await page.route('**/expenses', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue()
      return
    }
    const response = await route.fetch()
    const payload = (await response.json()) as readonly Record<string, unknown>[]
    await route.fulfill({
      response,
      json: payload.map((expense) =>
        expense['id'] === 'otro-historico' ? { ...expense, concept: '' } : expense,
      ),
    })
  })

  await page.goto('/gastos')
  const legacyRow = mainRows(page).filter({ hasText: 'Sin descripción' })
  await expect(legacyRow).toHaveCount(1)
  await expect(legacyRow).toContainText('$9.000')

  const dialog = await openEditExpense(page, 'Sin descripción')
  const description = dialog.getByLabel(descriptionInput, { exact: true })
  await expect(description).toHaveValue('')
  await expect(description).toHaveAttribute('aria-invalid', 'true')
  await expect(dialog.getByText('De 1 a 120 caracteres.', { exact: true })).toBeVisible()
  await page.unroute('**/expenses')

  await dialog.getByRole('button', { name: 'Guardar cambios', exact: true }).click()
  await expect(dialog).toBeVisible()
  await expect(
    dialog
      .getByRole('alert')
      .filter({ hasText: 'Completa la descripción del gasto Otros' })
      .first(),
  ).toBeVisible()
  expect((await readExpenses(request))[0]?.concept).toBe('Descripción previa')

  await description.fill('  Descripción nueva  ')
  await dialog.getByRole('button', { name: 'Guardar cambios', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(mainRows(page).filter({ hasText: 'Descripción nueva' })).toHaveCount(1)
  await expect(mainRows(page).filter({ hasText: 'Sin descripción' })).toHaveCount(0)
  expect((await readExpenses(request))[0]?.concept).toBe('Descripción nueva')
})

test('en el editor del flete un Otros sin descripción bloquea Guardar avance y no sobrescribe hasta completarlo', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: tripDate,
      deliveryDate: tripDate,
      origin: 'Maipú',
      destination: 'Rancagua',
    }),
  ])
  await page.goto(`/fletes/${tripId}/editar`)
  await selectTripTab(page, 'Gastos del flete')

  const group = page.getByRole('group', { name: 'Gasto 1', exact: true })
  const category = group.getByLabel('Categoría del gasto', { exact: true })
  await expect(category).toHaveValue('')
  await expect(category.locator('option:checked')).toHaveText('Selecciona una categoría')
  await expect(category.locator('option').first()).toBeDisabled()
  await expect(group.getByLabel(descriptionInput, { exact: true })).toHaveCount(0)
  await group.getByLabel('Monto del gasto', { exact: true }).fill('8500')

  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL(`/fletes/${tripId}/editar`)
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'Selecciona una categoría para el gasto' })
      .first(),
  ).toBeVisible()
  await expect(category).toHaveAttribute('aria-invalid', 'true')
  await expect(category).toBeFocused()
  expect(await readExpenses(request)).toHaveLength(0)

  await category.selectOption({ label: 'Otros' })
  const description = group.getByLabel(descriptionInput, { exact: true })
  await expect(description).toBeVisible()
  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL(`/fletes/${tripId}/editar`)
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'Completa la descripción del gasto Otros' })
      .first(),
  ).toBeVisible()
  await expect(description).toHaveAttribute('aria-invalid', 'true')
  await expect(description).toBeFocused()
  expect(await readExpenses(request)).toHaveLength(0)

  await description.fill('  Lavado de camión  ')
  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL('/fletes')
  const stored = await readExpenses(request)
  expect(stored).toHaveLength(1)
  expect(stored[0]).toMatchObject({
    tripId,
    category: 'other',
    concept: 'Lavado de camión',
    amount: 8500,
  })

  await page.goto('/gastos')
  const row = mainRows(page).filter({ hasText: 'Lavado de camión' })
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('14-12-2026 · Maipú → Rancagua')
  await expect(row).toContainText('$8.500')
  await page.getByLabel('Categoría', { exact: true }).fill('lavado')
  await expect(mainRows(page)).toHaveCount(1)
  await expect(mainRows(page).first()).toContainText('Lavado de camión')
})
