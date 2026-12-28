import { expect, test } from '../fixtures'
import {
  openCreateExpense,
  seedApiTripsWithExpenses,
  seedTrip,
} from '../support'

/**
 * S8 — los gastos generales y la categoría Combustible se retiraron.
 *
 * Todo gasto pertenece a un flete y se clasifica como `toll` u `other`; la API rechaza un gasto
 * sin flete o de categoría `fuel`, y el modal ya no ofrece «Sin flete» ni «Combustible».
 */
test('el modal exige un flete y ya no ofrece Combustible, y la API rechaza gastos generales o de combustible', async ({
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
  ).toHaveText(['Peajes', 'Otros'])

  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill('2026-12-10')
  await dialog.getByLabel('Concepto del gasto', { exact: true }).fill('Peaje')
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')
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

  const rejectedFuel = await request.put('/expenses', {
    data: {
      expenses: [
        {
          id: 'gasto-combustible-rechazado',
          tripId: 'flete-a',
          date: '2026-12-10',
          concept: 'Combustible',
          amount: 1000,
          category: 'fuel',
          needsReview: false,
        },
      ],
      removed: [],
    },
  })
  expect(rejectedFuel.status()).toBe(400)
})
