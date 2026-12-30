import { expect, test } from '../fixtures'
import {
  createExpense,
  expenseGroup,
  mainRows,
  openCreateExpense,
  openEditExpense,
  openTripEditor,
  seedApiTripsWithExpenses,
  seedTrip,
  selectTripTab,
} from '../support'

/**
 * «Mis gastos» — alta, edición, eliminación y asignación a un flete.
 *
 * Cubre anotar un gasto en un flete y verlo al reabrir, los defaults del modal de alta y las
 * salidas que no guardan (vacío, Escape, Cancelar y fondo), el flete obligatorio y su reflejo en
 * el editor del flete, reasignar entre fletes, corregir un gasto guardado conservando
 * categoría/revisión, y eliminar con ConfirmDialog (Cancelar, Escape, fondo y confirmación) incluso
 * en la misma sesión.
 */

/** El flete sembrado de las pruebas que asignan un gasto: se reconoce por su fecha. */
const tripDate = '2026-06-14'
const legacyTripId = 'flete-local'

/** Cómo se nombra ese flete en el selector del gasto: por su fecha, no por su identidad. */
const tripOption = 'Flete del 14 de junio de 2026'

/** Descripción con la que el helper completa un gasto «Otros» cuando no se indica otra. */
const otherDescription = 'Detalle del gasto Otros'

/** El gasto que se repite: un peaje, con su monto en pesos. */
const expense = { date: '2026-06-14', category: 'Otros', amount: '4000' } as const

/**
 * El segundo gasto del mismo flete: otra fecha y otro concepto, para tener dos filas que distinguir.
 *
 * Su fecha es anterior a la del peaje a propósito: la lista ordena de la más reciente a la más
 * antigua, así que el peaje sigue siendo el primero y el que se elimina es el segundo.
 */
const secondExpense = { date: '2026-06-10', category: 'Peajes', amount: '12000' } as const

/** Los tres datos corregidos del gasto guardado. */
const correctedExpense = {
  date: '2026-06-20',
  category: 'Repuestos',
  amount: '13500',
} as const

/** Mediodía del 15 de junio de 2026: junio es el mes actual de las pruebas con fechas de junio. */
const juneNow = new Date(2026, 5, 15, 12, 0, 0)

test('anotar un gasto en un flete y verlo al reabrir Mis gastos', async ({ page, request }) => {
  const tripId = 'flete-base'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: tripId, date: tripDate, destination: 'Rancagua' }),
  ], undefined, { now: juneNow })
  await page.goto('/gastos')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mis gastos')

  await expect(mainRows(page), 'todavía no hay gastos guardados').toHaveCount(0)
  await expect(page.getByRole('main').getByText(/Todavía no hay gastos guardados/)).toBeVisible()

  await createExpense(page, { ...expense, tripOption })

  // El selector ya no ofrece «Sin flete»: el gasto pertenece a un flete.
  const dialog = await openEditExpense(page, otherDescription)
  await expect(dialog.getByLabel('Flete', { exact: true }).locator('option')).toHaveText([tripOption])
  await expect(dialog.getByLabel('Flete', { exact: true })).toHaveValue(tripId)
  await expect(dialog.getByLabel('Fecha del gasto', { exact: true })).toHaveValue(expense.date)
  await expect(dialog.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('other')
  await expect(dialog.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4.000')
  await dialog.getByRole('button', { name: 'Cancelar' }).click()

  // Al volver, el gasto está en la lista unificada y persiste tras recargar.
  await page.reload()
  await expect(mainRows(page), 'el gasto quedó guardado').toHaveCount(1)
  await expect(
    page.getByRole('main').getByText(/Todavía no hay gastos guardados/),
    'la pantalla ya no está vacía',
  ).toHaveCount(0)
  const row = mainRows(page).first()
  await expect(row.getByText(otherDescription, { exact: true })).toBeVisible()
  await expect(row.getByText('14-06-2026 · Rancagua', { exact: true })).toBeVisible()
  await expect(row.getByText('$4.000', { exact: true })).toBeVisible()
})

test('crear un gasto con flete por defecto conserva los defaults y no guarda filas vacías', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'flete-a', date: '2026-12-10' }),
  ])
  await page.goto('/gastos')

  const action = page.getByRole('button', { name: 'Anotar gasto en flete' })
  await expect(action).toBeVisible()

  // Guardar un alta vacía no crea ninguna fila.
  let dialog = await openCreateExpense(page)
  await expect(dialog.getByLabel('Flete', { exact: true }).locator('option')).toHaveText([
    'Flete del 10 de diciembre de 2026',
  ])
  await expect(dialog.getByLabel('Flete', { exact: true })).toHaveValue('flete-a')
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
  await expect(dialog.getByLabel('Por revisar', { exact: true })).not.toBeChecked()

  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeHidden()
  await expect(mainRows(page)).toHaveCount(0)

  // Escape cierra sin guardar.
  dialog = await openCreateExpense(page)
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(mainRows(page)).toHaveCount(0)

  // Cancelar tampoco guarda.
  dialog = await openCreateExpense(page)
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')
  await dialog.getByRole('button', { name: 'Cancelar' }).click()
  await expect(dialog).toBeHidden()
  await expect(mainRows(page)).toHaveCount(0)

  // Un clic en el fondo cancela el modal.
  dialog = await openCreateExpense(page)
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')
  await page.mouse.click(5, 5)
  await expect(dialog).toBeHidden()
  await expect(mainRows(page)).toHaveCount(0)

  // Con contenido pero sin categoría, el modal bloquea el guardado y enfoca el placeholder.
  dialog = await openCreateExpense(page)
  const blockedCategory = dialog.getByLabel('Categoría del gasto', { exact: true })
  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill('2026-12-14')
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')
  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeVisible()
  await expect(
    dialog.getByRole('alert').filter({ hasText: 'Selecciona una categoría para el gasto' }).first(),
  ).toBeVisible()
  await expect(blockedCategory).toHaveAttribute('aria-invalid', 'true')
  await expect(blockedCategory).toBeFocused()
  await expect(mainRows(page)).toHaveCount(0)
  expect(await (await request.get('/expenses')).json()).toEqual([])

  // Al elegir Otros aparece la descripción obligatoria y su ausencia también bloquea.
  await blockedCategory.selectOption({ label: 'Otros' })
  const blockedDescription = dialog.getByLabel('Descripción del gasto Otros', { exact: true })
  await expect(blockedDescription).toBeVisible()
  await expect(blockedDescription).toHaveAttribute('required', '')
  await expect(blockedDescription).toHaveAttribute('maxlength', '120')
  await expect(dialog.getByText('De 1 a 120 caracteres.', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeVisible()
  await expect(
    dialog
      .getByRole('alert')
      .filter({ hasText: 'Completa la descripción del gasto Otros' })
      .first(),
  ).toBeVisible()
  await expect(blockedDescription).toHaveAttribute('aria-invalid', 'true')
  await expect(blockedDescription).toBeFocused()
  await expect(mainRows(page)).toHaveCount(0)
  expect(await (await request.get('/expenses')).json()).toEqual([])
  await dialog.getByRole('button', { name: 'Cancelar' }).click()
  await expect(dialog).toBeHidden()

  // Alta válida con el flete por defecto: `needsReview=false` y categoría elegida.
  await createExpense(page, { date: '2026-12-14', category: 'Otros', amount: '4000' })

  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  const row = rows.first()
  await expect(row.getByText(otherDescription, { exact: true })).toBeVisible()
  await expect(row.getByText('14-12', { exact: true })).toBeVisible()
  await expect(row.getByText('$4.000', { exact: true })).toBeVisible()
  await expect(row.locator('i.pi-receipt')).toBeVisible()

  // Al reabrir persiste con categoría `other`, sin revisión y con el flete elegido.
  await page.reload()
  await expect(mainRows(page)).toHaveCount(1)
  const edit = await openEditExpense(page, otherDescription)
  await expect(edit.getByLabel('Flete', { exact: true })).toHaveValue('flete-a')
  await expect(edit.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('other')
  await expect(edit.getByLabel('Por revisar', { exact: true })).not.toBeChecked()
  await expect(edit.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('2026-12-14')
  await expect(edit.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4.000')
  await expect(edit.getByLabel('Descripción del gasto Otros', { exact: true })).toHaveValue(
    otherDescription,
  )
})

test('asignarle un flete y verlo también en el editor de ese flete', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: legacyTripId, date: tripDate, destination: 'Rancagua' }),
  ], undefined, { now: juneNow })

  await page.goto('/gastos')
  const dialog = await openCreateExpense(page)
  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill(expense.date)
  await dialog.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: expense.category })
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill(expense.amount)
  await dialog
    .getByLabel('Descripción del gasto Otros', { exact: true })
    .fill(otherDescription)

  // El selector solo nombra el flete sembrado por su fecha y lo deja elegido por defecto.
  await expect(dialog.getByLabel('Flete', { exact: true }).locator('option')).toHaveText([tripOption])
  await expect(dialog.getByLabel('Flete', { exact: true })).toHaveValue(legacyTripId)
  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeHidden()

  // Sigue en la lista, ahora con la ruta de su flete.
  await expect(mainRows(page)).toHaveCount(1)
  const row = mainRows(page).first()
  await expect(row.getByText(otherDescription, { exact: true })).toBeVisible()
  await expect(row.getByText('14-06-2026 · Rancagua', { exact: true })).toBeVisible()
  await expect(row.getByText('$4.000', { exact: true })).toBeVisible()

  const edit = await openEditExpense(page, otherDescription)
  await expect(
    edit.getByLabel('Flete', { exact: true }).locator('option:checked'),
    'el gasto quedó asignado al flete',
  ).toHaveText(tripOption)
  await edit.getByRole('button', { name: 'Cancelar' }).click()

  // Y aparece en el editor de ese flete, con sus datos.
  await openTripEditor(page, legacyTripId)
  await expect(page.getByRole('heading', { name: 'Datos del flete' })).toBeVisible()
  await selectTripTab(page, 'Gastos del flete')
  const tripExpenses = page.getByRole('group', { name: /^Gasto \d+$/ })
  await expect(tripExpenses, 'el flete tiene el gasto que se le asignó').toHaveCount(1)
  const group = expenseGroup(page, 1)
  await expect(group.getByText('Gasto 1 · 14-06-2026', { exact: true })).toBeVisible()
  await expect(group.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('other')
  await expect(group.getByLabel('Descripción del gasto Otros', { exact: true })).toHaveValue(
    otherDescription,
  )
  await expect(group.getByLabel('Monto del gasto', { exact: true })).toHaveValue('4.000')
})

test('reasignar un gasto a otro flete lo mueve del editor anterior al nuevo', async ({ page, request }) => {
  const otherTripId = 'flete-otro'
  const otherTripOption = 'Flete del 15 de junio de 2026'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: legacyTripId,
      date: tripDate,
      deliveryDate: tripDate,
      destination: 'Rancagua',
    }),
    seedTrip({
      id: otherTripId,
      date: '2026-06-15',
      deliveryDate: '2026-06-15',
      destination: 'Talca',
    }),
  ], undefined, { now: juneNow })

  await page.goto('/gastos')
  // Sin fecha propia: el gasto hereda la fecha de entrega del flete al que pertenece.
  await createExpense(page, {
    category: expense.category,
    amount: expense.amount,
    tripOption,
  })
  const edit = await openEditExpense(page, otherDescription)
  await expect(edit.getByLabel('Flete', { exact: true }).locator('option')).toHaveText([
    tripOption,
    otherTripOption,
  ])
  await edit.getByLabel('Flete', { exact: true }).selectOption({ label: otherTripOption })
  await edit.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(edit).toBeHidden()

  await page.reload()
  await expect(mainRows(page), 'el gasto no se borró').toHaveCount(1)
  const row = mainRows(page).first()
  await expect(row.getByText(otherDescription, { exact: true })).toBeVisible()
  await expect(row.getByText('15-06-2026 · Talca', { exact: true })).toBeVisible()
  await expect(row.getByText('$4.000', { exact: true })).toBeVisible()

  // El editor del flete anterior ya no lo muestra; el nuevo flete sí lo tiene.
  await openTripEditor(page, legacyTripId)
  await expect(page.getByRole('heading', { name: 'Datos del flete' })).toBeVisible()
  await selectTripTab(page, 'Gastos del flete')
  const previousExpenses = page.getByRole('group', { name: /^Gasto \d+$/ })
  await expect(previousExpenses).toHaveCount(1)
  const emptyCategory = previousExpenses.getByLabel('Categoría del gasto', { exact: true })
  await expect(emptyCategory).toHaveValue('')
  await expect(emptyCategory.locator('option:checked')).toHaveText('Selecciona una categoría')
  await expect(emptyCategory.locator('option').first()).toBeDisabled()
  await openTripEditor(page, otherTripId)
  await selectTripTab(page, 'Gastos del flete')
  const newExpenseGroup = expenseGroup(page, 1)
  await expect(newExpenseGroup.getByLabel('Categoría del gasto', { exact: true })).toHaveValue(
    'other',
  )
})

test('corregir un gasto guardado conserva sus datos nuevos y su categoría/revisión', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'flete-base', date: tripDate }),
  ], undefined, { now: juneNow })
  await page.goto('/gastos')
  await createExpense(page, expense)

  // Se abre por teclado, sin conflictos de controles anidados.
  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  const rowButton = rows.first().getByRole('button')
  await rowButton.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Editar gasto' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('other')
  await expect(dialog.getByLabel('Por revisar', { exact: true })).not.toBeChecked()

  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill(correctedExpense.date)
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill(correctedExpense.amount)
  await dialog.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Repuestos' })
  await dialog.getByLabel('Por revisar', { exact: true }).check()
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(dialog).toBeHidden()

  await page.reload()
  await expect(mainRows(page)).toHaveCount(1)
  const row = mainRows(page).first()
  await expect(row.getByText(correctedExpense.category, { exact: true })).toBeVisible()
  const meta = row.getByText('20-06-2026 · Por revisar', { exact: true })
  await expect(meta).toBeVisible()
  await expect(meta).toHaveClass(/text-amber-700/)
  await expect(row.getByText('$13.500', { exact: true })).toBeVisible()
  await expect(row.locator('i.pi-wrench')).toBeVisible()

  const reopened = await openEditExpense(page, correctedExpense.category)
  await expect(reopened.getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    correctedExpense.date,
  )
  await expect(reopened.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('13.500')
  await expect(reopened.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('parts')
  await expect(reopened.getByLabel('Por revisar', { exact: true })).toBeChecked()
})

test('eliminar un gasto pregunta antes y solo confirma lo que corresponde', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'flete-base', date: tripDate }),
  ], undefined, { now: juneNow })
  await page.goto('/gastos')
  await createExpense(page, expense)
  await createExpense(page, secondExpense)

  await expect(mainRows(page), 'los dos gastos quedaron guardados').toHaveCount(2)

  const confirmation = page.getByRole('dialog', { name: '¿Eliminar gasto «Peajes»?' })
  const requestDeleteSecond = async () => {
    const dialog = await openEditExpense(page, secondExpense.category)
    await dialog.getByRole('button', { name: 'Eliminar gasto' }).click()
    await expect(dialog).toBeHidden()
    await expect(confirmation).toBeVisible()
    await expect(confirmation).toHaveAccessibleName('¿Eliminar gasto «Peajes»?')
    await expect(confirmation).toHaveAccessibleDescription(
      'Se quita de la lista de gastos y deja de aparecer en su flete, si tiene uno. Los demás gastos y los viajes quedan como están.',
    )
  }

  // Cancelar: pregunta, y el gasto se queda tal como estaba.
  await requestDeleteSecond()
  await confirmation.getByRole('button', { name: 'Cancelar' }).click()
  await expect(confirmation).toBeHidden()
  await expect(mainRows(page), 'Cancelar no borra nada').toHaveCount(2)

  // Escape: tampoco.
  await requestDeleteSecond()
  await page.keyboard.press('Escape')
  await expect(confirmation).toBeHidden()
  await expect(mainRows(page), 'Escape no borra nada').toHaveCount(2)

  // Clic en el fondo: tampoco.
  await requestDeleteSecond()
  await page.mouse.click(5, 5)
  await expect(confirmation).toBeHidden()
  await expect(mainRows(page), 'el clic en el fondo no borra nada').toHaveCount(2)

  // Confirmar: sale de la pantalla ese gasto y solo ese.
  await requestDeleteSecond()
  await confirmation.getByRole('button', { name: 'Sí, eliminar gasto' }).click()
  await expect(confirmation).toBeHidden()
  await expect(mainRows(page), 'el gasto confirmado sale de la lista').toHaveCount(1)
  await expect(
    mainRows(page).first().getByText(otherDescription, { exact: true }),
    'el otro gasto sigue en la lista',
  ).toBeVisible()

  // Y el borrado persiste al reabrir.
  await page.reload()
  await expect(mainRows(page), 'el gasto borrado no vuelve al reabrir').toHaveCount(1)
  const row = mainRows(page).first()
  await expect(row.getByText(otherDescription, { exact: true })).toBeVisible()
  await expect(row.getByText('14-06-2026', { exact: true })).toBeVisible()
  await expect(row.getByText('$4.000', { exact: true })).toBeVisible()
})

test('borrar un gasto recién guardado en la misma sesión lo borra de verdad', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'flete-base', date: tripDate }),
  ], undefined, { now: juneNow })
  await page.goto('/gastos')
  await createExpense(page, expense)

  const edit = await openEditExpense(page, otherDescription)
  await edit.getByRole('button', { name: 'Eliminar gasto' }).click()
  await expect(edit).toBeHidden()
  const confirmation = page.getByRole('dialog', { name: '¿Eliminar gasto «Otros»?' })
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Sí, eliminar gasto' }).click()

  await expect(mainRows(page)).toHaveCount(0)
  await page.reload()
  await expect(mainRows(page), 'no vuelve al recargar').toHaveCount(0)
})
