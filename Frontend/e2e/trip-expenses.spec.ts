import { expect, test, type Page } from '@playwright/test'

/**
 * Historia 3a — Gastos del flete (`plan.md`, «Historia 3a — Gastos del flete»).
 *
 * Un gasto tiene tres datos: fecha, concepto y monto. El monto puede quedar sin completar, igual
 * que el del abono. Vive dentro del editor del flete, con el mismo dibujo que los abonos.
 *
 * Los montos se escriben y se afirman con la regla chilena —punto de miles, coma decimal— porque
 * así los muestra la aplicación; el valor esperado sale del criterio, nunca de calcularlo igual
 * que el código.
 */

/** Un flete mínimo: lo único que hace falta para guardarlo es la fecha. */
const trip = { date: '2026-06-14', destination: 'Rancagua' } as const

/** El gasto que se repite en casi todas las pruebas: un peaje. */
const expense = { date: '2026-06-14', concept: 'Peaje', amount: '4000' } as const

/** El segundo gasto de un mismo flete, con otra fecha y otro concepto: una pensión. */
const secondExpense = { date: '2026-06-15', concept: 'Pensión', amount: '12000' } as const

/** Los tres datos corregidos del segundo gasto. */
const correctedExpense = {
  date: '2026-06-16',
  concept: 'Pensión y estacionamiento',
  amount: '13500',
} as const

/** Los datos de un abono, para probar que corregir un gasto no los toca. */
const advance = { date: '2026-06-14', concept: 'Peaje y petróleo', amount: '150000' } as const

/** Los datos de un gasto tal como se escriben en el formulario. */
type ExpenseFields = { date: string; concept: string; amount: string }

/** El bloque del gasto número `position`, que es el que rotula el `legend`. */
function expenseGroup(page: Page, position: number) {
  return page.getByRole('group', { name: `Gasto ${position}`, exact: true })
}

/** Escribe los tres datos de un gasto y deja el resto del formulario como está. */
async function fillExpense(page: Page, position: number, fields: ExpenseFields): Promise<void> {
  const group = expenseGroup(page, position)
  await group.getByLabel('Fecha del gasto', { exact: true }).fill(fields.date)
  await group.getByLabel('Concepto del gasto', { exact: true }).fill(fields.concept)
  await group.getByLabel('Monto del gasto (CLP)', { exact: true }).fill(fields.amount)
}

/** Escribe los tres datos del primer abono del flete. */
async function fillFirstAdvance(page: Page): Promise<void> {
  const group = page.getByRole('group', { name: 'Abono 1', exact: true })
  await group.getByLabel('Fecha del abono', { exact: true }).fill(advance.date)
  await group.getByLabel('Concepto del abono', { exact: true }).fill(advance.concept)
  await group.getByLabel('Monto recibido (CLP)', { exact: true }).fill(advance.amount)
}

/** Abre el editor del flete nuevo desde el inicio y anota los datos del viaje. */
async function openNewTrip(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await page.getByLabel('Fecha', { exact: true }).fill(trip.date)
  await page.getByLabel('Destino', { exact: true }).fill(trip.destination)
}

/** Guarda el flete desde el editor y vuelve a abrirlo desde la lista. */
async function saveAndReopen(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
}

/**
 * G1 (CA1). Anotar un gasto en un flete y verlo al volver a abrirlo.
 *
 * Es la prueba base de la historia: si el gasto no sobrevive al guardado, nada de lo demás importa.
 */
test('anotar un gasto en un flete y verlo al volver a abrirlo', async ({ page }) => {
  await openNewTrip(page)
  await fillExpense(page, 1, expense)

  await saveAndReopen(page)

  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(1)
  await expect(expenseGroup(page, 1).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    expense.date,
  )
  await expect(expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    expense.concept,
  )
  await expect(expenseGroup(page, 1).getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue(
    '4.000',
  )
})

/**
 * G2 (CA2). Anotar dos gastos en el mismo flete y conservar ambos.
 *
 * Un viaje tiene varios gastos —peaje, pensión, estacionamiento—, así que la lista tiene que
 * crecer sin que el segundo borre al primero ni se confundan: cada uno se distingue por su
 * `legend` y conserva sus propios tres datos.
 */
test('anotar dos gastos en el mismo flete y conservar ambos', async ({ page }) => {
  await openNewTrip(page)
  await fillExpense(page, 1, expense)

  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 2, secondExpense)

  await saveAndReopen(page)

  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(2)

  await expect(expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    expense.concept,
  )
  await expect(expenseGroup(page, 1).getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue(
    '4.000',
  )
  await expect(expenseGroup(page, 2).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    secondExpense.date,
  )
  await expect(expenseGroup(page, 2).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    secondExpense.concept,
  )
  await expect(expenseGroup(page, 2).getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue(
    '12.000',
  )
})

/**
 * G3 (CA3). Corregir fecha, concepto y monto de un gasto deja los demás y los abonos como estaban.
 *
 * Un gasto se corrige mal de dos maneras: no cambia nada, o se lleva puesto lo que estaba al lado.
 * Por eso se cambian los tres datos de un gasto y se afirma el otro gasto, el abono y el viaje.
 */
test('corregir fecha, concepto y monto de un gasto deja los demás y los abonos como estaban', async ({
  page,
}) => {
  await openNewTrip(page)
  await fillFirstAdvance(page)
  await fillExpense(page, 1, expense)
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 2, secondExpense)

  await saveAndReopen(page)

  await expenseGroup(page, 2)
    .getByLabel('Fecha del gasto', { exact: true })
    .fill(correctedExpense.date)
  await expenseGroup(page, 2)
    .getByLabel('Concepto del gasto', { exact: true })
    .fill(correctedExpense.concept)
  await expenseGroup(page, 2)
    .getByLabel('Monto del gasto (CLP)', { exact: true })
    .fill(correctedExpense.amount)

  // Se guarda con el mismo botón de siempre y no aparece un flete nuevo.
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await page.getByRole('link', { name: /^Abrir flete/ }).click()

  // El gasto corregido, con sus tres datos nuevos.
  await expect(expenseGroup(page, 2).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    correctedExpense.date,
  )
  await expect(expenseGroup(page, 2).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    correctedExpense.concept,
  )
  await expect(expenseGroup(page, 2).getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue(
    '13.500',
  )

  // El otro gasto, intacto.
  await expect(expenseGroup(page, 1).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    expense.date,
  )
  await expect(expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    expense.concept,
  )
  await expect(expenseGroup(page, 1).getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue(
    '4.000',
  )

  // El abono, intacto.
  const advanceGroup = page.getByRole('group', { name: 'Abono 1', exact: true })
  await expect(advanceGroup.getByLabel('Fecha del abono', { exact: true })).toHaveValue(advance.date)
  await expect(advanceGroup.getByLabel('Concepto del abono', { exact: true })).toHaveValue(
    advance.concept,
  )
  await expect(advanceGroup.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue(
    '150.000',
  )

  // Y el viaje, como estaba.
  await expect(page.getByLabel('Fecha', { exact: true })).toHaveValue(trip.date)
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue(trip.destination)
})

/**
 * G4 (CA4). Cancelar y Escape no borran nada; confirmar borra.
 *
 * Las tres ramas importan por separado: cancelar es un botón, Escape es otro camino —el
 * `onOpenChange` del diálogo de Radix, que reemplazó al `onCancel` del `<dialog>` nativo— y
 * confirmar es el único que borra. Un cambio que uniera dos de las tres borraría un gasto sin
 * querer, que es lo único de esta historia que no se puede deshacer.
 */
test('cancelar y Escape no eliminan el gasto, y confirmar lo elimina', async ({ page }) => {
  await openNewTrip(page)
  await fillExpense(page, 1, expense)
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 2, secondExpense)

  await saveAndReopen(page)

  const confirmation = page.getByRole('dialog')
  const expensesShown = page.getByRole('group', { name: /^Gasto \d+$/ })

  // Cancelar: el gasto se queda tal como estaba.
  await expenseGroup(page, 2).getByRole('button', { name: 'Eliminar gasto 2' }).click()
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Cancelar' }).click()
  await expect(confirmation).toBeHidden()
  await expect(expensesShown).toHaveCount(2)

  // Escape: tampoco.
  await expenseGroup(page, 2).getByRole('button', { name: 'Eliminar gasto 2' }).click()
  await expect(confirmation).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(confirmation).toBeHidden()
  await expect(expensesShown).toHaveCount(2)

  // Confirmar: sale ese gasto y queda el otro.
  await expenseGroup(page, 2).getByRole('button', { name: 'Eliminar gasto 2' }).click()
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Sí, eliminar gasto' }).click()
  await expect(confirmation).toBeHidden()

  await expect(expensesShown).toHaveCount(1)
  await expect(expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    expense.concept,
  )
})

/**
 * G5 (CA4). Eliminar un gasto deja intactos los demás y no vuelve al recargar.
 *
 * G4 prueba que el gasto sale de la lista; esta prueba que sale **del almacenamiento**, que es otra
 * cosa: una lista que solo se acorta en pantalla se ve bien hasta que se cierra el editor. Se guarda,
 * se recarga y se vuelve a abrir para que la afirmación sea sobre lo guardado y no sobre lo dibujado.
 */
test('eliminar un gasto deja intactos los demás y no vuelve al recargar', async ({ page }) => {
  await openNewTrip(page)
  await fillExpense(page, 1, expense)
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 2, secondExpense)

  await saveAndReopen(page)

  await expenseGroup(page, 2).getByRole('button', { name: 'Eliminar gasto 2' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sí, eliminar gasto' }).click()

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await page.reload()

  // El borrado sobrevive a la recarga, y el gasto que quedaba sigue con sus datos.
  const expensesShown = page.getByRole('group', { name: /^Gasto \d+$/ })
  await expect(expensesShown).toHaveCount(1)
  await expect(expenseGroup(page, 1).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    expense.date,
  )
  await expect(expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    expense.concept,
  )
  await expect(expenseGroup(page, 1).getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue(
    '4.000',
  )
})
