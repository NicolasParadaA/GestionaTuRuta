import { expect, test } from '../fixtures'
import {
  mainRows,
  openCreateExpense,
  openEditExpense,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
} from '../support'

/**
 * S5 — gastos de fletes terminados protegidos en «Mis gastos».
 *
 * Un gasto asignado a un flete terminado no se puede editar ni eliminar y muestra por qué; los
 * gastos de otros fletes sin terminar siguen editables. El selector de flete nunca ofrece un flete
 * terminado, y la API sigue rechazando el cambio con 409.
 */

test('un gasto de flete terminado queda bloqueado con explicación y no se puede reasignar a un flete terminado', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-terminado',
        date: '2026-12-01',
        deliveryDate: '2026-12-02',
        freightValue: 1000000,
        origin: 'Cerrado',
        destination: 'Sur',
        product: 'Asfalto',
      }),
      seedTrip({
        id: 'flete-abierto',
        date: '2026-12-10',
        origin: 'Abierto',
        destination: 'Sur',
        product: 'Asfalto',
      }),
      seedTrip({
        id: 'flete-abierto-2',
        date: '2026-12-11',
        origin: 'Abierto 2',
        destination: 'Sur',
        product: 'Asfalto',
      }),
    ],
    [
      seedExpense({
        id: 'gasto-protegido',
        tripId: 'flete-terminado',
        date: '2026-12-01',
        concept: 'Peaje terminado',
        amount: 5000,
        category: 'toll',
      }),
      seedExpense({
        id: 'gasto-abierto',
        tripId: 'flete-abierto',
        date: '2026-12-10',
        concept: 'Peaje abierto',
        amount: 6000,
        category: 'food',
      }),
      seedExpense({
        id: 'gasto-otro-abierto',
        tripId: 'flete-abierto-2',
        date: '2026-12-11',
        concept: 'Peaje otro abierto',
        amount: 7000,
        category: 'parts',
      }),
    ],
  )
  // El gasto debe existir antes de terminar el flete: la API rechaza tocar gastos de un flete terminado.
  const finishResponse = await request.put('/trips/flete-terminado/finished', {
    data: { finished: true },
  })
  expect(finishResponse.status()).toBe(200)
  await page.goto('/gastos')

  const protectedRow = mainRows(page).filter({ hasText: 'Peajes' })
  await expect(protectedRow).toContainText('Flete terminado')

  const protectedDialog = await openEditExpense(page, 'Peajes')
  await expect(
    protectedDialog.getByText(
      'Este gasto pertenece a un flete terminado. Reabre el flete para editarlo o eliminarlo.',
      { exact: true },
    ),
  ).toBeVisible()
  for (const label of [
    'Fecha del gasto',
    'Monto del gasto (CLP)',
    'Categoría del gasto',
    'Flete',
    'Por revisar',
  ]) {
    await expect(
      protectedDialog.getByLabel(label, { exact: true }),
      `${label} bloqueado`,
    ).toBeDisabled()
  }
  await expect(
    protectedDialog.getByRole('button', { name: 'Guardar cambios', exact: true }),
  ).toBeDisabled()
  await expect(
    protectedDialog.getByRole('button', { name: 'Eliminar gasto', exact: true }),
  ).toBeDisabled()
  await protectedDialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(protectedDialog).toBeHidden()

  // Un gasto de un flete sin terminar sigue editable y guarda el cambio.
  const openDialog = await openEditExpense(page, 'Alimentación')
  await expect(openDialog.getByLabel('Categoría del gasto', { exact: true })).toBeEnabled()
  await expect(
    openDialog.getByRole('button', { name: 'Eliminar gasto', exact: true }),
  ).toBeEnabled()
  await openDialog.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Otros' })
  await openDialog
    .getByLabel('Descripción del gasto Otros', { exact: true })
    .fill('Detalle del gasto Otros')
  await openDialog.getByRole('button', { name: 'Guardar cambios', exact: true }).click()
  await expect(openDialog).toBeHidden()
  await expect(mainRows(page).filter({ hasText: 'Alimentación' })).toHaveCount(0)
  await expect(
    mainRows(page).filter({ hasText: 'Detalle del gasto Otros' }),
  ).toHaveCount(1)

  // Un gasto de otro flete abierto sigue editable; su selector no ofrece el flete terminado.
  const open2Dialog = await openEditExpense(page, 'Repuestos')
  await expect(open2Dialog.getByLabel('Categoría del gasto', { exact: true })).toBeEnabled()
  await expect(
    open2Dialog.getByRole('button', { name: 'Eliminar gasto', exact: true }),
  ).toBeEnabled()
  await expect(open2Dialog.getByLabel('Flete', { exact: true }).locator('option')).toHaveText([
    'Flete del 10 de diciembre de 2026',
    'Flete del 11 de diciembre de 2026',
  ])
  await open2Dialog.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Otros' })
  await open2Dialog
    .getByLabel('Descripción del gasto Otros', { exact: true })
    .fill('Detalle del gasto Otros')
  await open2Dialog.getByRole('button', { name: 'Guardar cambios', exact: true }).click()
  await expect(open2Dialog).toBeHidden()
  await expect(mainRows(page).filter({ hasText: 'Repuestos' })).toHaveCount(0)
  await expect(
    mainRows(page).filter({ hasText: 'Detalle del gasto Otros' }),
  ).toHaveCount(2)

  // Tampoco un gasto nuevo puede asignarse a un flete terminado.
  const createDialog = await openCreateExpense(page)
  await expect(createDialog.getByLabel('Flete', { exact: true }).locator('option')).toHaveText([
    'Flete del 10 de diciembre de 2026',
    'Flete del 11 de diciembre de 2026',
  ])
  await createDialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(createDialog).toBeHidden()

  // El gasto protegido sigue intacto y la API rechaza el intento con 409.
  const storedResponse = await request.get('/expenses')
  expect(storedResponse.status()).toBe(200)
  const stored = (await storedResponse.json()) as Array<{ id: string; concept: string }>
  expect(stored.find((expense) => expense.id === 'gasto-protegido')?.concept).toBe(
    'Peaje terminado',
  )
  const rejected = await request.put('/expenses', {
    data: {
      expenses: stored.map((expense) =>
        expense.id === 'gasto-protegido' ? { ...expense, concept: 'Cambio prohibido' } : expense,
      ),
      removed: [],
    },
  })
  expect(rejected.status()).toBe(409)
  expect(await rejected.json()).toEqual({ error: { message: 'Trip is finished' } })
})
