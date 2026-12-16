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

/** Expande la sección colapsada del acordeón antes de editar una fila nueva. */
async function expandSection(page: Page, action: string): Promise<void> {
  await page.getByRole('heading', { name: 'Datos del flete' }).waitFor()
  const button = page.getByRole('button', { name: action, exact: true })
  if ((await button.count()) > 0) await button.click()
}

/** Escribe los tres datos de un gasto y deja el resto del formulario como está. */
async function fillExpense(page: Page, position: number, fields: ExpenseFields): Promise<void> {
  await expandSection(page, '+ Gasto')
  const group = expenseGroup(page, position)
  await group.getByLabel('Fecha del gasto', { exact: true }).fill(fields.date)
  await group.getByLabel('Concepto del gasto', { exact: true }).fill(fields.concept)
  await group.getByLabel('Monto del gasto (CLP)', { exact: true }).fill(fields.amount)
}

/** Escribe los tres datos del primer abono del flete. */
async function fillFirstAdvance(page: Page): Promise<void> {
  await expandSection(page, '+ Abono')
  const group = page.getByRole('group', { name: 'Abono 1', exact: true })
  await group.getByLabel('Fecha del abono', { exact: true }).fill(advance.date)
  await group.getByLabel('Concepto del abono', { exact: true }).fill(advance.concept)
  await group.getByLabel('Monto recibido (CLP)', { exact: true }).fill(advance.amount)
}

/** Abre el editor del flete nuevo desde el inicio y anota los datos del viaje. */async function openNewTrip(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await page.getByLabel('Fecha', { exact: true }).fill(trip.date)
  await page.getByLabel('Destino', { exact: true }).fill(trip.destination)
  await expandSection(page, '+ Gasto')
}

/** Guarda el flete desde el editor y vuelve a abrirlo desde la lista. */
async function saveAndReopen(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
}

/** La clave y la forma con las que una versión anterior dejaba los fletes en el navegador. */
const storageKey = 'mi-cuaderno-de-ruta.fletes.v1'

/** Siembra el almacén con fletes ya guardados, sin pasar por el formulario. */
async function seed(page: Page, trips: readonly unknown[]): Promise<void> {
  await page.goto('/')
  await page.evaluate(
    ({ key, payload }: { key: string; payload: string }) =>
      window.localStorage.setItem(key, payload),
    { key: storageKey, payload: JSON.stringify(trips) },
  )
  await page.goto('/fletes')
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
 * G6 (CA5). Guardar un gasto sin monto y mostrarlo «por completar», no como cero.
 *
 * Un gasto de cero pesos no existe: el vacío significa «todavía no sé cuánto». Si esa diferencia se
 * perdiera, el saldo de la Historia 4 restaría un gasto que nadie hizo, que es peor que no restar
 * nada. La prueba afirma el valor vacío y además que no sea `0`, en los dos sentidos.
 */
test('guardar un gasto sin monto y mostrarlo por completar, no como cero', async ({ page }) => {
  await openNewTrip(page)
  await fillExpense(page, 1, { date: expense.date, concept: expense.concept, amount: '' })

  await saveAndReopen(page)

  // El gasto se guarda igual: lo que le falta es el monto, no el gasto.
  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(1)
  await expect(expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    expense.concept,
  )

  const amount = expenseGroup(page, 1).getByLabel('Monto del gasto (CLP)', { exact: true })
  await expect(amount, 'el monto sigue por completar').toHaveValue('')
  await expect(amount, 'el monto no se rellenó con cero').not.toHaveValue('0')
  await expect(amount, 'la casilla invita a completarlo').toHaveAttribute(
    'placeholder',
    'Por completar',
  )
})

/**
 * G7. El gasto nuevo propone la fecha del flete y se puede cambiar.
 *
 * La propuesta no es un valor inicial congelado: mientras nadie la toque, la fila sigue a la fecha
 * del viaje, porque lo normal es anotar el flete primero y los gastos después. En cuanto el chofer
 * escribe una fecha propia, esa fila deja de seguirlo; y si la vacía, vuelve a seguirlo.
 *
 * La prueba mira también lo guardado, y ahí está lo fino: la fecha propuesta **no se guarda** en el
 * gasto. `''` significa «no la completé» y la pantalla la resuelve con la del flete, así que un
 * flete viejo con filas sin fecha propia sigue mostrando la fecha correcta después de recargar.
 */
test('el gasto nuevo sigue a la fecha del flete hasta que se cambia a mano', async ({ page }) => {
  await openNewTrip(page)

  const tripDate = page.getByLabel('Fecha', { exact: true })
  const firstDate = expenseGroup(page, 1).getByLabel('Fecha del gasto', { exact: true })
  const secondDate = expenseGroup(page, 2).getByLabel('Fecha del gasto', { exact: true })

  // La primera fila sigue a la fecha del viaje, que se escribió después de que la fila existiera.
  await expect(firstDate).toHaveValue(trip.date)

  await tripDate.fill(secondExpense.date)
  await expect(firstDate).toHaveValue(secondExpense.date)

  // Al agregar otro gasto, la fecha del viaje también es la propuesta.
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await expect(secondDate).toHaveValue(secondExpense.date)

  // Una fecha escrita a mano manda: esa fila deja de seguir al viaje.
  await fillExpense(page, 2, correctedExpense)
  await tripDate.fill('2026-06-20')
  await expect(secondDate).toHaveValue(correctedExpense.date)
  await expect(firstDate).toHaveValue('2026-06-20')

  // Vaciarla la vuelve a atar, y lo guardado respeta las dos cosas después de recargar.
  await fillExpense(page, 1, { date: '', concept: expense.concept, amount: expense.amount })
  await saveAndReopen(page)

  await expect(expenseGroup(page, 1).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    '2026-06-20',
  )
  await expect(expenseGroup(page, 2).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    correctedExpense.date,
  )
})

/**
 * G8. Abrir un flete guardado antes de los gastos sin perder sus datos ni inventar gastos.
 *
 * Es el borde de dato guardado de esta historia: `expenses` es una clave nueva dentro del flete, y
 * una lectura que la exigiera dejaría ilegible el flete que el chofer ya tenía. Se siembra el almacén
 * con la forma exacta que dejaba la versión anterior —con abonos y sin gastos—, porque es un dato que
 * la interfaz de hoy no puede producir.
 *
 * Se afirma además que guardarlo no inventa un gasto: la fila vacía se descarta, igual que en los
 * abonos, así que un viaje sin gastos sigue sin gastos después de pasar por el editor.
 */
test('abrir un flete guardado antes de los gastos sin perder sus datos ni inventar gastos', async ({
  page,
}) => {
  /** Un flete con la forma de la Historia 2: diez campos, abonos y ninguna clave `expenses`. */
  const legacy = {
    id: 'viejo-sin-gastos',
    date: '2026-04-20',
    guide: '8802',
    origin: 'San Antonio',
    destination: 'Rancagua',
    product: 'ca-24 Asfalto',
    weight: 31000,
    departure: '06:15',
    arrival: '11:40',
    notes: 'Pesaje en balanza norte',
    advances: [{ id: 'abono-1', date: '2026-04-20', concept: 'Peaje y petróleo', amount: 160000 }],
  } as const

  await seed(page, [legacy])

  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/viejo-sin-gastos\/editar$/)

  // Los datos del viaje y su abono, intactos.
  await expect(page.getByLabel('Fecha', { exact: true })).toHaveValue(legacy.date)
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue(legacy.destination)
  await expect(page.getByLabel('Kilos (kg)', { exact: true })).toHaveValue('31.000')
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue(legacy.notes)
  await expect(
    page.getByRole('group', { name: 'Abono 1', exact: true }).getByLabel('Monto recibido (CLP)', {
      exact: true,
    }),
  ).toHaveValue('160.000')

  // Sin gastos guardados el editor ofrece la fila vacía de siempre, con la fecha del viaje propuesta.
  const expensesShown = page.getByRole('group', { name: /^Gasto \d+$/ })
  await expect(expensesShown).toHaveCount(1)
  await expect(expenseGroup(page, 1).getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue(
    '',
  )
  await expect(expenseGroup(page, 1).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    legacy.date,
  )

  // Guardar el flete viejo no le inventa un gasto ni le borra lo que tenía.
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await page.getByRole('link', { name: /^Abrir flete/ }).click()

  await expect(expensesShown).toHaveCount(1)
  await expect(
    expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true }),
  ).toHaveValue('')
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue(legacy.notes)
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

test('descartar la eliminación desde el fondo conserva el gasto guardado', async ({ page }) => {
  await openNewTrip(page)
  await fillExpense(page, 1, expense)
  await saveAndReopen(page)

  const expenseRows = page.getByRole('group', { name: /^Gasto \d+$/ })
  const confirmation = page.getByRole('dialog')
  await expenseGroup(page, 1).getByRole('button', { name: 'Eliminar gasto 1' }).click()
  await expect(confirmation).toBeVisible()

  // El clic fuera de la superficie visible del diálogo es una cancelación, no una confirmación.
  await page.mouse.click(5, 5)
  await expect(confirmation).toBeHidden()
  await expect(expenseRows).toHaveCount(1)
  await expect(expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    expense.concept,
  )

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(expenseRows).toHaveCount(1)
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

test('elegir categoría y Por revisar en un gasto del flete se guarda y se ve en Mis gastos', async ({
  page,
}) => {
  await openNewTrip(page)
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
  const rows = page.getByRole('main').getByRole('listitem')
  await expect(rows).toHaveCount(1)
  await expect(rows.first().getByText(expense.concept, { exact: true })).toBeVisible()
  await expect(rows.first().getByText(/Por revisar/)).toBeVisible()
  await expect(rows.first().locator('i.pi-ticket')).toBeVisible()
})
