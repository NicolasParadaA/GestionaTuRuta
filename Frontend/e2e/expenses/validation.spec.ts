import { expect, test } from '../fixtures'
import {
  createExpense,
  expenseGroup,
  mainRows,
  openCreateExpense,
  openEditExpense,
  openTripEditor,
  selectTripTab,
  seedApiTripsWithExpenses,
  seedTrip,
} from '../support'

/**
 * «Mis gastos» — límites, validaciones y fecha efectiva.
 *
 * Cubre guardar sin monto (queda «Por completar», nunca en cero), el catálogo de categorías del
 * modal y el monto inválido que conserva lo tecleado sin crear un número, y la fecha efectiva de
 * un gasto con flete: la hereda, sigue la del nuevo flete al reasignarlo y conserva su fecha
 * propia cuando la escribe.
 */

/** El flete heredado de la prueba de fecha efectiva: se reconoce por su fecha. */
const tripDate = '2026-06-14'
const legacyTripId = 'flete-local'

/** Cómo se nombran los fletes en el selector del gasto: por su fecha, no por su identidad. */
const tripOption = 'Flete del 14 de junio de 2026'
const otherTripId = 'flete-local-2'
const otherTripOption = 'Flete del 20 de junio de 2026'

/** Una fecha propia del gasto, distinta de la del flete, para ver que deja de seguirla. */
const ownDate = '2026-06-18'

/** Mediodía del 15 de junio de 2026: junio es el mes actual de las pruebas con fechas de junio. */
const juneNow = new Date(2026, 5, 15, 12, 0, 0)

test('guardar un gasto sin monto lo deja por completar, no como cero', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: legacyTripId, date: tripDate }),
  ], undefined, { now: juneNow })
  await page.goto('/gastos')
  await createExpense(page, { date: '2026-06-14', category: 'Alimentación', amount: '' })

  await page.reload()
  await expect(mainRows(page)).toHaveCount(1)
  const row = mainRows(page).first()
  await expect(row.getByText('Alimentación', { exact: true })).toBeVisible()
  await expect(
    row.getByText('Por completar', { exact: true }),
    'el monto sigue por completar',
  ).toBeVisible()
  await expect(row.getByText('$0', { exact: true }), 'el monto no se rellenó con cero').toHaveCount(
    0,
  )

  const dialog = await openEditExpense(page, 'Alimentación')
  const amount = dialog.getByLabel('Monto del gasto (CLP)', { exact: true })
  await expect(amount, 'el monto sigue vacío al reabrir').toHaveValue('')
  await expect(amount, 'la casilla invita a completarlo').toHaveAttribute(
    'placeholder',
    'Por completar',
  )
})

test('los límites y validaciones conservan el texto tecleado y no crean montos inválidos', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: legacyTripId, date: '2026-12-14' }),
  ])
  await page.goto('/gastos')

  const dialog = await openCreateExpense(page)

  const category = dialog.getByLabel('Categoría del gasto', { exact: true })
  await expect(category.locator('option')).toHaveText([
    'Selecciona una categoría',
    'Peajes',
    'Repuestos',
    'Alimentación',
    'Pasajes',
    'Otros',
  ])
  await expect(category).toHaveValue('')
  await expect(category.locator('option:checked')).toHaveText('Selecciona una categoría')
  await expect(category.locator('option').first()).toBeDisabled()
  await category.selectOption({ label: 'Alimentación' })
  await expect(category).toHaveValue('food')

  const amount = dialog.getByLabel('Monto del gasto (CLP)', { exact: true })
  await amount.pressSequentially('12,5,5')
  await expect(amount, 'el monto inválido conserva lo tecleado mientras se edita').toHaveValue(
    '12,5,5',
  )

  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill('2026-12-14')
  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeHidden()

  // Un monto inválido no se convierte en número: queda por completar, no en cero.
  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first().getByText('Alimentación', { exact: true })).toBeVisible()
  await expect(rows.first().getByText('Por completar', { exact: true })).toBeVisible()
  await expect(rows.first().getByText('$0', { exact: true })).toHaveCount(0)

  await page.reload()
  const edit = await openEditExpense(page, 'Alimentación')
  await expect(edit.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('food')
  await expect(edit.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('')
  await expect(edit.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveAttribute(
    'placeholder',
    'Por completar',
  )
})

test('un gasto hereda la fecha del viaje, sigue la del nuevo flete y conserva su fecha propia', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: legacyTripId,
      date: tripDate,
      deliveryDate: tripDate,
      destination: 'Rancagua',
    }),
    seedTrip({
      id: otherTripId,
      date: '2026-06-20',
      deliveryDate: '2026-06-20',
      destination: 'Talca',
    }),
  ], undefined, { now: juneNow })

  await page.goto('/gastos')
  const dialog = await openCreateExpense(page)
  await dialog.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Peajes' })
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')
  await dialog.getByLabel('Flete', { exact: true }).selectOption({ label: tripOption })
  await expect(dialog.getByLabel('Fecha del gasto', { exact: true })).toHaveValue(tripDate)
  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeHidden()

  // Con flete y sin fecha propia, el gasto se lee con la del viaje.
  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first().getByText('Peajes', { exact: true })).toBeVisible()
  await expect(rows.first().getByText('14-06-2026 · Rancagua', { exact: true })).toBeVisible()

  // El gasto quedó asociado al flete y se ve en su editor.
  await openTripEditor(page, legacyTripId)
  await expect(page.getByRole('heading', { name: 'Datos del flete' })).toBeVisible()
  await selectTripTab(page, 'Gastos del flete')
  const tripGroup = expenseGroup(page, 1)
  await expect(tripGroup.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('toll')
  await expect(tripGroup.getByText('Gasto 1 · 14-06-2026', { exact: true })).toBeVisible()

  // Reasignarlo a otro flete sin fecha propia hace que siga la fecha del nuevo viaje.
  await page.goto('/gastos')
  let edit = await openEditExpense(page, 'Peajes')
  await expect(edit.getByLabel('Fecha del gasto', { exact: true })).toHaveValue(tripDate)
  await edit.getByLabel('Flete', { exact: true }).selectOption({ label: otherTripOption })
  await expect(edit.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('2026-06-20')
  await edit.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(edit).toBeHidden()
  await expect(rows.first().getByText('20-06-2026 · Talca', { exact: true })).toBeVisible()

  // Escribir una fecha propia la conserva por sobre la del viaje actual y de otro flete.
  edit = await openEditExpense(page, 'Peajes')
  await edit.getByLabel('Fecha del gasto', { exact: true }).fill(ownDate)
  await edit.getByLabel('Flete', { exact: true }).selectOption({ label: tripOption })
  await edit.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(edit).toBeHidden()

  await expect(rows.first().getByText('18-06-2026 · Rancagua', { exact: true })).toBeVisible()
  await page.reload()
  await expect(
    rows.first().getByText('18-06-2026 · Rancagua', { exact: true }),
    'la fecha propia sobrevive al guardado',
  ).toBeVisible()
})
