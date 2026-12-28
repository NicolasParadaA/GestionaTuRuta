import { expect, test, type APIRequestContext, type Page } from '../fixtures'
import {
  advanceGroup,
  expandSection,
  expenseGroup,
  fillAdvance,
  fillExpense,
  mainRows,
  openTripEditor,
  saveTripAndReturnToList,
  seedApiTripsWithExpenses,
  seedTrip,
  selectTripTab,
} from '../support'

test.use({ viewport: { width: 390, height: 844 } })

/**
 * Gastos del flete — CRUD (G1–G5 y categoría/revisión).
 *
 * Historia 3a — Gastos del flete (`plan.md`, «Historia 3a — Gastos del flete»).
 *
 * Un gasto tiene fecha, concepto y monto. En el editor del flete la fecha es de solo lectura y
 * sigue la fecha del viaje; el monto puede quedar sin completar, igual que el del abono.
 *
 * Historia 7: el flete, sus cargas, sus abonos y sus gastos viven en la API. Por eso estas
 * pruebas siembran el flete por la API y abren su editor por la dirección `/fletes/:id/editar`.
 *
 * Las afirmaciones se hacen sobre lo que muestra la pantalla y, cuando se guarda el flete, sobre
 * su núcleo y sus gastos persistidos en la API.
 *
 * Los montos se escriben y se afirman con la regla chilena —punto de miles, coma decimal— porque
 * así los muestra la aplicación; el valor esperado sale del criterio, nunca de calcularlo igual
 * que el código.
 */

/** Un flete mínimo: lo único que hace falta para guardarlo es la fecha. */
const trip = { date: '2026-06-14', destination: 'Rancagua' } as const

/** El gasto que se repite en casi todas las pruebas: un peaje. */
const expense = { concept: 'Peaje', amount: '4000' } as const

/** El segundo gasto de un mismo flete: un estacionamiento. */
const secondExpense = { concept: 'Estacionamiento', amount: '12000' } as const

/** Concepto y monto corregidos del segundo gasto. */
const correctedExpense = {
  concept: 'Lavado y estacionamiento',
  amount: '13500',
} as const

/** Los datos de un abono, para probar que corregir un gasto no los toca. */
const advance = { concept: 'Peaje y petróleo', amount: '150000' } as const

/** La identidad del flete sembrado en la API que abre el editor. */
const localTripId = 'flete-local-1'

/** Mediodía del 15 de junio de 2026: junio es el mes actual de estas pruebas. */
const juneNow = new Date(2026, 5, 15, 12, 0, 0)

/** Abre el editor de un flete sembrado en la API. */
const openSeededEditor = (page: Page): Promise<void> => openTripEditor(page, localTripId)

/** Siembra un flete de la API sin registros y abre su editor, listo para anotar gastos. */
async function openSavedTrip(page: Page, request: APIRequestContext): Promise<void> {
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: localTripId,
        date: trip.date,
        deliveryDate: trip.date,
        destination: trip.destination,
      }),
    ],
    undefined,
    { now: juneNow },
  )
  await openSeededEditor(page)
  await expandSection(page, '+ Gasto')
}

/** Guarda el flete desde el editor y vuelve a abrir el flete sembrado. */
async function saveAndReopen(page: Page): Promise<void> {
  await saveTripAndReturnToList(page)
  await openSeededEditor(page)
  await expandSection(page, '+ Gasto')
}

/**
 * G1 (CA1). Anotar un gasto en un flete y verlo al volver a abrirlo.
 *
 * Es la prueba base de la historia: si el gasto no sobrevive al guardado, nada de lo demás importa.
 */
test('anotar un gasto en un flete y verlo al volver a abrirlo', async ({ page, request }) => {
  await openSavedTrip(page, request)
  await fillExpense(page, 1, expense)

  await saveAndReopen(page)

  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(1)
  await expect(expenseGroup(page, 1).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    '14-06-2026',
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
 * Un viaje tiene varios gastos —peaje, lavado, estacionamiento—, así que la lista tiene que
 * crecer sin que el segundo borre al primero ni se confundan: cada uno se distingue por su
 * `legend` y conserva su concepto y su monto.
 */
test('anotar dos gastos en el mismo flete y conservar ambos', async ({ page, request }) => {
  await openSavedTrip(page, request)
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
    '14-06-2026',
  )
  await expect(expenseGroup(page, 2).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    secondExpense.concept,
  )
  await expect(expenseGroup(page, 2).getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue(
    '12.000',
  )
})

/**
 * G3 (CA3). Corregir concepto y monto de un gasto deja los demás y los abonos como estaban.
 *
 * Un gasto se corrige mal de dos maneras: no cambia nada, o se lleva puesto lo que estaba al lado.
 * Por eso se cambian concepto y monto de un gasto y se afirma el otro gasto, el abono y el viaje.
 */
test('corregir concepto y monto de un gasto deja los demás y los abonos como estaban', async ({
  page,
  request,
}) => {
  await openSavedTrip(page, request)
  await fillAdvance(page, 1, advance)
  await fillExpense(page, 1, expense)
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 2, secondExpense)

  await saveAndReopen(page)

  await expenseGroup(page, 2)
    .getByLabel('Concepto del gasto', { exact: true })
    .fill(correctedExpense.concept)
  await expenseGroup(page, 2)
    .getByLabel('Monto del gasto (CLP)', { exact: true })
    .fill(correctedExpense.amount)

  // Se guarda con el mismo botón de siempre y se reabre el flete sembrado.
  await saveTripAndReturnToList(page)
  await openSeededEditor(page)
  await selectTripTab(page, 'Gastos del flete')

  // El gasto corregido conserva la fecha del viaje y muestra concepto y monto nuevos.
  await expect(expenseGroup(page, 2).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    '14-06-2026',
  )
  await expect(expenseGroup(page, 2).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    correctedExpense.concept,
  )
  await expect(expenseGroup(page, 2).getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue(
    '13.500',
  )

  // El otro gasto, intacto.
  await expect(expenseGroup(page, 1).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    '14-06-2026',
  )
  await expect(expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    expense.concept,
  )
  await expect(expenseGroup(page, 1).getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue(
    '4.000',
  )

  // El abono, intacto.
  await selectTripTab(page, 'Abonos del flete')
  const abono = advanceGroup(page, 1)
  await expect(abono.getByLabel('Fecha del abono', { exact: true })).toHaveValue('14-06-2026')
  await expect(abono.getByLabel('Concepto del abono', { exact: true })).toHaveValue(advance.concept)
  await expect(abono.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('150.000')

  // Y el viaje, como estaba.
  await selectTripTab(page, 'Datos del flete')
  await expect(page.getByLabel('Fecha', { exact: true })).toHaveValue(trip.date)
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue(trip.destination)
})

/**
 * G4 (CA4). Cancelar y Escape no borran nada; confirmar borra.
 *
 * Las tres ramas importan por separado: cancelar es un botón, Escape lo resuelve `closeOnEscape`
 * del `ConfirmDialog` de PrimeReact y confirmar es el único que borra. Un cambio que uniera dos de
 * las tres borraría un gasto sin querer, que es lo único de esta historia que no se puede deshacer.
 */
test('cancelar y Escape no eliminan el gasto, y confirmar lo elimina', async ({ page, request }) => {
  await openSavedTrip(page, request)
  await fillExpense(page, 1, expense)
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 2, secondExpense)

  await saveAndReopen(page)

  const confirmation = page.getByRole('dialog')
  const expensesShown = page.getByRole('group', { name: /^Gasto \d+$/ })

  // Cancelar: el gasto se queda tal como estaba; el diálogo expone su nombre y descripción.
  const deleteSecond = expenseGroup(page, 2).getByRole('button', { name: 'Eliminar gasto 2' })
  await deleteSecond.click()
  await expect(confirmation).toBeVisible()
  await expect(confirmation).toHaveAccessibleName('¿Eliminar Gasto 2?')
  await expect(confirmation).toHaveAccessibleDescription(
    'Se quita solo de este flete. Los demás gastos, los abonos y los datos del viaje quedan como están.',
  )
  const confirmButton = confirmation.getByRole('button', { name: 'Sí, eliminar gasto' })
  await confirmButton.focus()
  await page.keyboard.press('Tab')
  await expect(confirmation.locator(':focus')).toHaveCount(1)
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
test('eliminar un gasto deja intactos los demás y no vuelve al recargar', async ({ page, request }) => {
  await openSavedTrip(page, request)
  await fillExpense(page, 1, expense)
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 2, secondExpense)

  await saveAndReopen(page)

  await expenseGroup(page, 2).getByRole('button', { name: 'Eliminar gasto 2' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sí, eliminar gasto' }).click()

  await saveTripAndReturnToList(page)
  await openSeededEditor(page)
  await page.reload()
  await selectTripTab(page, 'Gastos del flete')

  // El borrado sobrevive a la recarga, y el gasto que quedaba sigue con sus datos.
  const expensesShown = page.getByRole('group', { name: /^Gasto \d+$/ })
  await expect(expensesShown).toHaveCount(1)
  await expect(expenseGroup(page, 1).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    '14-06-2026',
  )
  await expect(expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    expense.concept,
  )
  await expect(expenseGroup(page, 1).getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue(
    '4.000',
  )
})

test('elegir categoría y Por revisar en un gasto del flete se guarda y se ve en Mis gastos', async ({
  page,
  request,
}) => {
  await openSavedTrip(page, request)
  await fillExpense(page, 1, expense)

  const group = expenseGroup(page, 1)
  await expect(group.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('other')
  await expect(group.getByLabel('Por revisar', { exact: true })).not.toBeChecked()

  await group
    .getByLabel('Categoría del gasto', { exact: true })
    .selectOption({ label: 'Peajes' })
  await group.getByLabel('Por revisar', { exact: true }).check()

  await saveAndReopen(page)

  const reopened = expenseGroup(page, 1)
  await expect(reopened.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('toll')
  await expect(reopened.getByLabel('Por revisar', { exact: true })).toBeChecked()
  await expect(reopened.getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    expense.concept,
  )
  await expect(reopened.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4.000')

  // La categoría y la revisión también se reflejan en «Mis gastos».
  await page.goto('/gastos')
  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first().getByText(expense.concept, { exact: true })).toBeVisible()
  await expect(rows.first().getByText(/Por revisar/)).toBeVisible()
  await expect(rows.first().locator('i.pi-ticket')).toBeVisible()
})
