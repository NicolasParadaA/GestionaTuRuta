import { expect, test } from '../fixtures'
import {
  openCreateExpense,
  seedApiTripsWithExpenses,
  seedTrip,
} from '../support'

/**
 * S8 — los gastos generales y la categoría Combustible se retiraron.
 *
 * Todo gasto pertenece a un flete y se clasifica con el catálogo estático `toll`, `parts`, `food`
 * u `other`; la API rechaza un gasto sin flete o con una categoría fuera del catálogo, y el modal
 * ya no ofrece «Sin flete» ni «Combustible».
 */
test('el modal exige un flete y ya no ofrece Combustible, y la API rechaza gastos generales o categorías inválidas', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'flete-a', date: '2026-12-10', destination: 'Rancagua' }),
  ])
  await page.goto('/gastos')

  const dialog = await openCreateExpense(page)
  await expect(dialog.getByLabel('Flete', { exact: true }).locator('option')).toHaveText([
    'Flete del 10 de diciembre de 2026',
  ])
  await expect(dialog.getByLabel('Flete', { exact: true })).toHaveValue('flete-a')
  await expect(
    dialog.getByLabel('Categoría del gasto', { exact: true }).locator('option'),
  ).toHaveText([
    'Selecciona una categoría',
    'Peajes',
    'Repuestos',
    'Alimentación',
    'Pasajes',
    'Otros',
  ])
  await expect(dialog.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('')
  await expect(
    dialog.getByLabel('Descripción del gasto Otros', { exact: true }),
  ).toHaveCount(0)

  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill('2026-12-10')
  await dialog
    .getByLabel('Categoría del gasto', { exact: true })
    .selectOption({ label: 'Otros' })
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')
  await dialog.getByLabel('Descripción del gasto Otros', { exact: true }).fill('Estacionamiento')
  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeHidden()

  const rejectedGeneral = await request.put('/expenses', {
    data: {
      expenses: [
        {
          id: 'gasto-general-rechazado',
          tripId: null,
          date: '2026-12-10',
          concept: 'General',
          amount: 1000,
          category: 'other',
          needsReview: false,
        },
      ],
      removed: [],
    },
  })
  expect(rejectedGeneral.status()).toBe(400)

  const rejectedCategory = await request.put('/expenses', {
    data: {
      expenses: [
        {
          id: 'gasto-categoria-invalida',
          tripId: 'flete-a',
          date: '2026-12-10',
          concept: 'Categoría inválida',
          amount: 1000,
          category: 'maintenance',
          needsReview: false,
        },
      ],
      removed: [],
    },
  })
  expect(rejectedCategory.status()).toBe(400)
})
