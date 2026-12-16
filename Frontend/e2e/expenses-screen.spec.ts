import { expect, test, type Page } from '@playwright/test'

/**
 * Historia 3b / T4 — «Mis gastos»: todos los gastos guardados, sean de un flete o de ninguno,
 * con el modal de alta/edición y eliminación con ConfirmDialog.
 *
 * Se conserva la cobertura funcional de la Historia 3b adaptada a la pantalla rediseñada:
 * anotar un gasto general, asignarle un flete, quitárselo, eliminarlo con confirmación, dejarlo
 * por completar sin monto, la fecha efectiva heredada del flete, la corrección de datos y el
 * borrado de un gasto recién guardado en la misma sesión.
 *
 * Se escribe lo que se teclea y se afirma lo que se ve: el monto se anota `4000` y se muestra
 * `4.000` según la regla es-CL de `src/lib/number.ts`. El reloj se fija antes de navegar para que
 * el período visible y el resumen mensual no dependan del día en que corra la suite.
 */

const fixedNow = new Date(2026, 11, 15, 12, 0, 0)

/** El flete de las pruebas que asignan un gasto: se reconoce por su fecha. */
const trip = { date: '2026-06-14', destination: 'Rancagua' } as const

/** El gasto general que se repite: un peaje, con su monto en pesos. */
const expense = { date: '2026-06-14', concept: 'Peaje', amount: '4000' } as const

/** Cómo se nombra ese flete en el selector del gasto: por su fecha, no por su identidad. */
const tripOption = 'Flete del 14 de junio de 2026'

/** El gasto general que no lleva fecha propia: el concepto y el monto alcanzan para guardarlo. */
const undatedExpense = { concept: 'Peaje', amount: '4000' } as const

/** Una fecha propia del gasto, distinta de la del flete, para ver que deja de seguirla. */
const ownDate = '2026-06-18'

/** Los tres datos corregidos del gasto guardado. */
const correctedExpense = {
  date: '2026-06-20',
  concept: 'Peaje y estacionamiento',
  amount: '13500',
} as const

/**
 * El segundo gasto general: otra fecha y otro concepto, para tener dos filas que distinguir.
 *
 * Su fecha es anterior a la del peaje a propósito: la lista ordena de la más reciente a la más
 * antigua, así que el peaje sigue siendo el primero y el que se elimina es el segundo.
 */
const secondExpense = { date: '2026-06-10', concept: 'Estacionamiento', amount: '12000' } as const

/** Las filas de la lista de movimientos dentro del contenido principal. */
const savedRows = (page: Page) => page.getByRole('main').getByRole('listitem')

type ExpenseFields = {
  date?: string
  concept: string
  amount: string
  tripOption?: string
  category?: string
  needsReview?: boolean
}

/** Fija el reloj local antes de cargar la aplicación. */
async function installClock(page: Page): Promise<void> {
  await page.clock.install({ time: fixedNow })
}

/** Abre el modal de alta desde la acción principal. */
async function openCreate(page: Page) {
  await page.getByRole('button', { name: 'Anotar gasto en flete' }).click()
  const dialog = page.getByRole('dialog', { name: 'Anotar gasto en flete' })
  await expect(dialog).toBeVisible()
  return dialog
}

/** Abre la edición de la fila que contiene el concepto indicado. */
async function openEdit(page: Page, concept: string) {
  const row = savedRows(page).filter({ hasText: concept }).first()
  await row.getByRole('button').click()
  const dialog = page.getByRole('dialog', { name: 'Editar gasto' })
  await expect(dialog).toBeVisible()
  return dialog
}

/** Crea un gasto desde el modal: rellena lo indicado y guarda. */
async function createExpense(page: Page, fields: ExpenseFields): Promise<void> {
  const dialog = await openCreate(page)
  if (fields.date !== undefined) {
    await dialog.getByLabel('Fecha del gasto', { exact: true }).fill(fields.date)
  }
  await dialog.getByLabel('Concepto del gasto', { exact: true }).fill(fields.concept)
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill(fields.amount)
  if (fields.tripOption !== undefined) {
    await dialog.getByLabel('Flete', { exact: true }).selectOption({ label: fields.tripOption })
  }
  if (fields.category !== undefined) {
    await dialog
      .getByLabel('Categoría del gasto', { exact: true })
      .selectOption({ label: fields.category })
  }
  if (fields.needsReview !== undefined) {
    const review = dialog.getByLabel('Por revisar', { exact: true })
    if (fields.needsReview) await review.check()
    else await review.uncheck()
  }
  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeHidden()
}

/** Anota un flete desde su formulario, que es el viaje que el selector de «Mis gastos» ofrece. */
async function createTrip(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await page.getByLabel('Fecha', { exact: true }).fill(trip.date)
  await page.getByLabel('Destino', { exact: true }).fill(trip.destination)
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
}

/** Abre el editor del único flete guardado. */
async function openOnlyTrip(page: Page): Promise<void> {
  await page.goto('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/[^/]+\/editar$/)
  await expect(page.getByRole('heading', { name: 'Datos del flete' })).toBeVisible()
}

test('anotar un gasto sin flete y verlo al reabrir Mis gastos', async ({ page }) => {
  await installClock(page)
  await page.goto('/gastos')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mis gastos')

  await expect(savedRows(page), 'todavía no hay gastos guardados').toHaveCount(0)
  await expect(page.getByRole('main').getByText(/Todavía no hay gastos guardados/)).toBeVisible()

  await createExpense(page, expense)

  // Sin lista de fletes, el selector solo ofrece «Sin flete».
  const dialog = await openEdit(page, expense.concept)
  await expect(dialog.getByLabel('Flete', { exact: true }).locator('option')).toHaveText([
    'Sin flete',
  ])
  await expect(dialog.getByLabel('Flete', { exact: true }), 'el gasto no es de ningún flete').toHaveValue(
    '',
  )
  await expect(dialog.getByLabel('Fecha del gasto', { exact: true })).toHaveValue(expense.date)
  await expect(dialog.getByLabel('Concepto del gasto', { exact: true })).toHaveValue(expense.concept)
  await expect(dialog.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4.000')
  await dialog.getByRole('button', { name: 'Cancelar' }).click()

  // Al volver, el gasto está en la lista unificada y persiste tras recargar.
  await page.reload()
  await expect(savedRows(page), 'el gasto quedó guardado').toHaveCount(1)
  await expect(
    page.getByRole('main').getByText(/Todavía no hay gastos guardados/),
    'la pantalla ya no está vacía',
  ).toHaveCount(0)
  const row = savedRows(page).first()
  await expect(row.getByText(expense.concept, { exact: true })).toBeVisible()
  await expect(row.getByText('14-06-2026', { exact: true })).toBeVisible()
  await expect(row.getByText('$4.000', { exact: true })).toBeVisible()
})

test('asignarle un flete y verlo también en el editor de ese flete', async ({ page }) => {
  await installClock(page)
  await createTrip(page)

  await page.goto('/gastos')
  const dialog = await openCreate(page)
  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill(expense.date)
  await dialog.getByLabel('Concepto del gasto', { exact: true }).fill(expense.concept)
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill(expense.amount)

  // El selector arranca en «Sin flete» y nombra el viaje guardado por su fecha.
  await expect(dialog.getByLabel('Flete', { exact: true }).locator('option')).toHaveText([
    'Sin flete',
    tripOption,
  ])
  await dialog.getByLabel('Flete', { exact: true }).selectOption({ label: tripOption })
  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeHidden()

  // Sigue en la lista, ahora con la ruta de su flete.
  await expect(savedRows(page)).toHaveCount(1)
  const row = savedRows(page).first()
  await expect(row.getByText(expense.concept, { exact: true })).toBeVisible()
  await expect(row.getByText('14-06-2026 · Rancagua', { exact: true })).toBeVisible()
  await expect(row.getByText('$4.000', { exact: true })).toBeVisible()

  const edit = await openEdit(page, expense.concept)
  await expect(
    edit.getByLabel('Flete', { exact: true }).locator('option:checked'),
    'el gasto quedó asignado al flete',
  ).toHaveText(tripOption)
  await edit.getByRole('button', { name: 'Cancelar' }).click()

  // Y aparece en el editor de ese flete, con sus datos.
  await openOnlyTrip(page)
  const tripExpenses = page.getByRole('group', { name: /^Gasto \d+$/ })
  await expect(tripExpenses, 'el flete tiene el gasto que se le asignó').toHaveCount(1)
  const group = page.getByRole('group', { name: 'Gasto 1', exact: true })
  await expect(group.getByText('Gasto 1 · 14-06-2026', { exact: true })).toBeVisible()
  await expect(group.getByLabel('Concepto del gasto', { exact: true })).toHaveValue(expense.concept)
  await expect(group.getByLabel('Monto del gasto', { exact: true })).toHaveValue('4.000')
})

test('quitarle el flete lo saca del editor y lo deja en la lista de gastos', async ({ page }) => {
  await installClock(page)
  await createTrip(page)

  await page.goto('/gastos')
  await createExpense(page, { ...expense, tripOption })
  const edit = await openEdit(page, expense.concept)
  await edit.getByLabel('Flete', { exact: true }).selectOption({ label: 'Sin flete' })
  await edit.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(edit).toBeHidden()

  await page.reload()
  await expect(savedRows(page), 'el gasto no se borró').toHaveCount(1)
  const row = savedRows(page).first()
  await expect(row.getByText(expense.concept, { exact: true })).toBeVisible()
  await expect(row.getByText('14-06-2026', { exact: true })).toBeVisible()
  await expect(row.getByText('$4.000', { exact: true })).toBeVisible()
  await expect(row.getByText(/Rancagua/), 'ya no muestra la ruta del flete').toHaveCount(0)

  // El editor del flete vuelve a ofrecer solo la fila vacía de siempre, tras expandir + Gasto.
  await openOnlyTrip(page)
  await page.getByRole('button', { name: '+ Gasto', exact: true }).click()
  const tripExpenses = page.getByRole('group', { name: /^Gasto \d+$/ })
  await expect(tripExpenses, 'el gasto salió del flete').toHaveCount(1)
  await expect(tripExpenses.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('')
  await expect(tripExpenses.getByLabel('Monto del gasto', { exact: true })).toHaveValue('')
  await expect(tripExpenses.getByText('Gasto 1 · 14-06-2026', { exact: true })).toBeVisible()
})

test('eliminar un gasto pregunta antes y solo confirma lo que corresponde', async ({ page }) => {
  await installClock(page)
  await page.goto('/gastos')
  await createExpense(page, expense)
  await createExpense(page, secondExpense)

  await expect(savedRows(page), 'los dos gastos quedaron guardados').toHaveCount(2)

  const confirmation = page.getByRole('dialog')
  const requestDeleteSecond = async () => {
    const dialog = await openEdit(page, secondExpense.concept)
    await dialog.getByRole('button', { name: 'Eliminar gasto' }).click()
    await expect(dialog).toBeHidden()
    await expect(confirmation).toBeVisible()
    await expect(confirmation).toHaveAccessibleName('¿Eliminar gasto «Estacionamiento»?')
    await expect(confirmation).toHaveAccessibleDescription(
      'Se quita de la lista de gastos y deja de aparecer en su flete, si tiene uno. Los demás gastos y los viajes quedan como están.',
    )
  }

  // Cancelar: pregunta, y el gasto se queda tal como estaba.
  await requestDeleteSecond()
  await confirmation.getByRole('button', { name: 'Cancelar' }).click()
  await expect(confirmation).toBeHidden()
  await expect(savedRows(page), 'Cancelar no borra nada').toHaveCount(2)

  // Escape: tampoco.
  await requestDeleteSecond()
  await page.keyboard.press('Escape')
  await expect(confirmation).toBeHidden()
  await expect(savedRows(page), 'Escape no borra nada').toHaveCount(2)

  // Confirmar: sale de la pantalla ese gasto y solo ese.
  await requestDeleteSecond()
  await confirmation.getByRole('button', { name: 'Sí, eliminar gasto' }).click()
  await expect(confirmation).toBeHidden()
  await expect(savedRows(page), 'el gasto confirmado sale de la lista').toHaveCount(1)
  await expect(
    savedRows(page).first().getByText(expense.concept, { exact: true }),
    'el otro gasto sigue en la lista',
  ).toBeVisible()

  // Y el borrado persiste al reabrir.
  await page.reload()
  await expect(savedRows(page), 'el gasto borrado no vuelve al reabrir').toHaveCount(1)
  const row = savedRows(page).first()
  await expect(row.getByText(expense.concept, { exact: true })).toBeVisible()
  await expect(row.getByText('14-06-2026', { exact: true })).toBeVisible()
  await expect(row.getByText('$4.000', { exact: true })).toBeVisible()
})

test('guardar un gasto sin monto lo deja por completar, no como cero', async ({ page }) => {
  await installClock(page)
  await page.goto('/gastos')
  await createExpense(page, { date: expense.date, concept: expense.concept, amount: '' })

  await page.reload()
  await expect(savedRows(page)).toHaveCount(1)
  const row = savedRows(page).first()
  await expect(row.getByText(expense.concept, { exact: true })).toBeVisible()
  await expect(row.getByText('Por completar', { exact: true }), 'el monto sigue por completar').toBeVisible()
  await expect(row.getByText('$0', { exact: true }), 'el monto no se rellenó con cero').toHaveCount(0)

  const dialog = await openEdit(page, expense.concept)
  const amount = dialog.getByLabel('Monto del gasto (CLP)', { exact: true })
  await expect(amount, 'el monto sigue vacío al reabrir').toHaveValue('')
  await expect(amount, 'la casilla invita a completarlo').toHaveAttribute(
    'placeholder',
    'Por completar',
  )
})

test('un gasto con flete y sin fecha propia se lee con la fecha del flete, y escribirla la conserva', async ({
  page,
}) => {
  await installClock(page)
  await createTrip(page)

  await page.goto('/gastos')
  const dialog = await openCreate(page)
  await dialog.getByLabel('Concepto del gasto', { exact: true }).fill(undatedExpense.concept)
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill(undatedExpense.amount)
  await dialog.getByLabel('Flete', { exact: true }).selectOption({ label: tripOption })
  await expect(dialog.getByLabel('Fecha del gasto', { exact: true })).toHaveValue(trip.date)
  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeHidden()

  // Con flete y sin fecha propia, el gasto se lee con la del viaje.
  const row = savedRows(page).first()
  await expect(row.getByText('14-06-2026 · Rancagua', { exact: true })).toBeVisible()

  // Escribir una fecha propia la guarda y deja de seguir al flete.
  const edit = await openEdit(page, undatedExpense.concept)
  await expect(edit.getByLabel('Fecha del gasto', { exact: true })).toHaveValue(trip.date)
  await edit.getByLabel('Fecha del gasto', { exact: true }).fill(ownDate)
  await expect(edit.getByLabel('Fecha del gasto', { exact: true })).toHaveValue(ownDate)
  await edit.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(edit).toBeHidden()

  await page.reload()
  await expect(
    savedRows(page).first().getByText('18-06-2026 · Rancagua', { exact: true }),
    'la fecha propia sobrevive al guardado',
  ).toBeVisible()
})

test('corregir un gasto guardado conserva sus datos nuevos y su categoría/revisión', async ({
  page,
}) => {
  await installClock(page)
  await page.goto('/gastos')
  await createExpense(page, expense)

  const edit = await openEdit(page, expense.concept)
  await edit.getByLabel('Fecha del gasto', { exact: true }).fill(correctedExpense.date)
  await edit.getByLabel('Concepto del gasto', { exact: true }).fill(correctedExpense.concept)
  await edit.getByLabel('Monto del gasto (CLP)', { exact: true }).fill(correctedExpense.amount)
  await edit.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Peajes' })
  await edit.getByLabel('Por revisar', { exact: true }).check()
  await edit.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(edit).toBeHidden()

  await page.reload()
  await expect(savedRows(page)).toHaveCount(1)
  const row = savedRows(page).first()
  await expect(row.getByText(correctedExpense.concept, { exact: true })).toBeVisible()
  await expect(row.getByText('20-06-2026 · Por revisar', { exact: true })).toBeVisible()
  await expect(row.getByText('$13.500', { exact: true })).toBeVisible()
  await expect(row.locator('i.pi-ticket')).toBeVisible()

  const reopened = await openEdit(page, correctedExpense.concept)
  await expect(reopened.getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    correctedExpense.date,
  )
  await expect(reopened.getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    correctedExpense.concept,
  )
  await expect(reopened.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('13.500')
  await expect(reopened.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('toll')
  await expect(reopened.getByLabel('Por revisar', { exact: true })).toBeChecked()
})

test('borrar un gasto recién guardado en la misma sesión lo borra de verdad', async ({ page }) => {
  await installClock(page)
  await page.goto('/gastos')
  await createExpense(page, expense)

  const edit = await openEdit(page, expense.concept)
  await edit.getByRole('button', { name: 'Eliminar gasto' }).click()
  await expect(edit).toBeHidden()
  const confirmation = page.getByRole('dialog', { name: '¿Eliminar gasto «Peaje»?' })
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Sí, eliminar gasto' }).click()

  await expect(savedRows(page)).toHaveCount(0)
  await page.reload()
  await expect(savedRows(page), 'no vuelve al recargar').toHaveCount(0)
})
