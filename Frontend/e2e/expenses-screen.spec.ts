import { expect, test, type Page } from '@playwright/test'

/**
 * Historia 3b — Gastos generales, la pantalla «Gastos» (`plan.md`, «Historia 3b — Gastos generales»).
 *
 * Un gasto es una sola cosa, sea de un viaje o de ninguno: la pantalla «Gastos» los muestra todos y
 * es donde se anota el que no pertenece a ningún flete, con el mismo dibujo de fila que el editor
 * del flete —fecha, concepto y monto— y un selector de flete opcional.
 *
 * Las pruebas de esta lista son las de la historia y van en orden: anotar el gasto general (E1),
 * asignarle un flete (E2), quitárselo (E3), eliminarlo con confirmación (E4) y dejarlo por
 * completar cuando no tiene monto (E5). La tercera es la que más importa de las tres primeras,
 * porque la asignación tiene que ser una sola: si el gasto se copiara al flete en vez de apuntarlo,
 * quitarle el flete dejaría una copia huérfana en el viaje.
 *
 * Las tres últimas llegan de la revisión nativa: la fecha del gasto que sigue a la del flete
 * (E6, E7) y la corrección de un gasto ya guardado (E8), que no tenía prueba propia.
 *
 * Se escribe lo que se teclea, no lo que la aplicación calcula: el monto se anota `4000` y se
 * afirma `4.000`, que es como lo muestra la regla chilena de `src/lib/number.ts`.
 */

/** El flete de las pruebas que asignan un gasto: se reconoce por su fecha, que es como lo nombra la app. */
const trip = { date: '2026-06-14', destination: 'Rancagua' } as const

/** El gasto general que se repite: un peaje, con su monto en pesos. */
const expense = { date: '2026-06-14', concept: 'Peaje', amount: '4000' } as const

/** Cómo se nombra ese flete en el selector del gasto: por su fecha, no por su identidad. */
const tripOption = 'Flete del 14 de junio de 2026'

/** El gasto general que no lleva fecha propia: el concepto y el monto alcanzan para guardarlo. */
const undatedExpense = { concept: 'Peaje', amount: '4000' } as const

/** Una fecha propia del gasto, distinta de la del flete, para ver que deja de seguirla. */
const ownDate = '2026-06-18'

/** Los tres datos corregidos del gasto guardado de la prueba E8. */
const correctedExpense = {
  date: '2026-06-20',
  concept: 'Peaje y estacionamiento',
  amount: '13500',
} as const

/**
 * El segundo gasto general: otra fecha y otro concepto, para tener dos filas que distinguir.
 *
 * Su fecha es anterior a la del peaje a propósito: la lista ordena de la más reciente a la más
 * antigua, así que el peaje sigue siendo «Gasto 1» y el que se elimina es «Gasto 2».
 */
const secondExpense = { date: '2026-06-10', concept: 'Pensión', amount: '12000' } as const

/** Las filas que la pantalla muestra: una por gasto guardado. */
const savedRows = (page: Page) => page.getByRole('main').getByRole('listitem')

/** Los tres datos de un gasto tal como se escriben en el formulario. */
type ExpenseFields = { date: string; concept: string; amount: string }

/**
 * La fila `position` del formulario: el mismo `fieldset` con `legend` «Gasto N» que usa el editor
 * del flete, así que la prueba la encuentra por su nombre accesible y no por su posición en el DOM.
 */
const expenseGroup = (page: Page, position: number) =>
  page.getByRole('group', { name: `Gasto ${position}`, exact: true })

/** El selector de flete de esa fila. */
const tripSelect = (page: Page, position: number) =>
  expenseGroup(page, position).getByLabel('Flete del gasto', { exact: true })

/** El botón que pide eliminar esa fila: el mismo que ofrece el editor del flete, con su posición. */
const deleteButton = (page: Page, position: number) =>
  expenseGroup(page, position).getByRole('button', { name: `Eliminar gasto ${position}` })

/** El casillero de la fecha de esa fila: el que muestra la fecha con la que el gasto se lee. */
const dateField = (page: Page, position: number) =>
  expenseGroup(page, position).getByLabel('Fecha del gasto', { exact: true })

/** El encabezado del tramo de los gastos que no tienen fecha de ninguna forma. */
const undatedTitle = (page: Page) => page.getByRole('heading', { name: 'Fecha por completar' })

/** Las filas de ese tramo, que es la única lista de la pantalla con nombre accesible. */
const undatedRows = (page: Page) =>
  page.getByRole('list', { name: 'Fecha por completar' }).getByRole('listitem')

/** Escribe los tres datos de un gasto en la fila `position` y deja el resto del formulario como está. */
async function fillExpense(page: Page, position: number, fields: ExpenseFields): Promise<void> {
  const group = expenseGroup(page, position)
  await group.getByLabel('Fecha del gasto', { exact: true }).fill(fields.date)
  await group.getByLabel('Concepto del gasto', { exact: true }).fill(fields.concept)
  await group.getByLabel('Monto del gasto (CLP)', { exact: true }).fill(fields.amount)
}

/** Anota un flete desde su formulario, que es el viaje que el selector de «Gastos» ofrece después. */
async function createTrip(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await page.getByLabel('Fecha', { exact: true }).fill(trip.date)
  await page.getByLabel('Destino', { exact: true }).fill(trip.destination)
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
}

/** Guarda la lista desde «Gastos» y vuelve a abrir la pantalla, que es lo que las pruebas miran. */
async function saveAndReopen(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Guardar gastos' }).click()
  // La recarga es la reapertura: si el gasto no quedó guardado, la pantalla no puede mostrarlo.
  await page.reload()
}

/** Abre el editor del único flete guardado. */
async function openOnlyTrip(page: Page): Promise<void> {
  await page.goto('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/[^/]+\/editar$/)
}

/**
 * E1 (CA1). Anotar un gasto sin flete y verlo al reabrir Gastos.
 *
 * Es la prueba base de la historia: el chofer entra a «Gastos» sin estar en ningún flete, anota
 * uno y lo encuentra ahí cuando vuelve. Sin esto no hay gasto general, solo gastos de viaje.
 *
 * Se afirma además que el selector arranca en «Sin flete»: un gasto anotado desde esta pantalla no
 * pertenece a ningún viaje salvo que se diga.
 */
test('anotar un gasto sin flete y verlo al reabrir Gastos', async ({ page }) => {
  await page.goto('/gastos')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gastos')

  // Sin nada guardado la pantalla lo dice y no hay ninguna fila de gasto guardado.
  await expect(savedRows(page), 'todavía no hay gastos guardados').toHaveCount(0)
  await expect(page.getByRole('main').getByText(/Todavía no hay gastos guardados/)).toBeVisible()

  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 1, expense)

  await expect(
    tripSelect(page, 1),
    'un gasto anotado acá no es de ningún flete',
  ).toHaveValue('')

  await saveAndReopen(page)

  // Al volver, el gasto está: es la lista y también la fila que se puede corregir.
  await expect(savedRows(page), 'el gasto quedó anotado').toHaveCount(1)
  await expect(
    page.getByRole('main').getByText(/Todavía no hay gastos guardados/),
    'la pantalla ya no está vacía',
  ).toHaveCount(0)

  const group = expenseGroup(page, 1)
  await expect(group.getByLabel('Fecha del gasto', { exact: true })).toHaveValue(expense.date)
  await expect(
    group.getByLabel('Concepto del gasto', { exact: true }),
    'el concepto quedó guardado',
  ).toHaveValue(expense.concept)
  await expect(
    group.getByLabel('Monto del gasto (CLP)', { exact: true }),
    'el monto se lee en es-CL',
  ).toHaveValue('4.000')
  await expect(tripSelect(page, 1)).toHaveValue('')
})

/**
 * E2 (CA2). Asignarle un flete y verlo también en el editor de ese flete.
 *
 * El selector ofrece «Sin flete» y un flete por cada viaje guardado, nombrado por su fecha, que es
 * lo que el chofer reconoce de un viaje. Al asignarlo, el gasto no se copia al flete: el editor lo
 * muestra porque el gasto lo apunta, con sus tres datos tal como se escribieron acá.
 */
test('asignarle un flete y verlo también en el editor de ese flete', async ({ page }) => {
  await createTrip(page)

  await page.goto('/gastos')
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 1, expense)

  // El selector arranca en «Sin flete» y nombra el viaje guardado por su fecha.
  await expect(tripSelect(page, 1).locator('option')).toHaveText(['Sin flete', tripOption])
  await tripSelect(page, 1).selectOption({ label: tripOption })

  await saveAndReopen(page)

  // Sigue en la lista de gastos, ahora apuntando a su flete.
  await expect(savedRows(page)).toHaveCount(1)
  await expect(
    expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true }),
    'el gasto quedó guardado',
  ).toHaveValue(expense.concept)
  await expect(
    tripSelect(page, 1).locator('option:checked'),
    'el gasto quedó asignado al flete',
  ).toHaveText(tripOption)

  // Y aparece en el editor de ese flete, con sus tres datos.
  await openOnlyTrip(page)

  const tripExpenses = page.getByRole('group', { name: /^Gasto \d+$/ })
  await expect(tripExpenses, 'el flete tiene el gasto que se le asignó').toHaveCount(1)

  const group = expenseGroup(page, 1)
  await expect(group.getByLabel('Fecha del gasto', { exact: true })).toHaveValue(expense.date)
  await expect(group.getByLabel('Concepto del gasto', { exact: true })).toHaveValue(expense.concept)
  await expect(group.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4.000')
})

/**
 * E3 (CA3). Quitarle el flete: sale del editor y sigue en la lista.
 *
 * Es el borde que distingue una asociación de una copia. Si asignar un gasto lo copiara dentro del
 * flete, quitarle el flete dejaría la copia en el viaje y el gasto seguiría restando en él; acá se
 * afirma que después de quitarlo el editor vuelve a ofrecer solo la fila vacía de siempre, mientras
 * el gasto sigue en «Gastos» con sus datos.
 */
test('quitarle el flete lo saca del editor y lo deja en la lista de gastos', async ({ page }) => {
  await createTrip(page)

  // Punto de partida: un gasto asignado al flete.
  await page.goto('/gastos')
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 1, expense)
  await tripSelect(page, 1).selectOption({ label: tripOption })
  await saveAndReopen(page)

  // Se le quita el flete y se guarda.
  await tripSelect(page, 1).selectOption({ label: 'Sin flete' })
  await saveAndReopen(page)

  // Sigue en la lista de gastos, sin flete y con sus datos intactos.
  await expect(savedRows(page), 'el gasto no se borró').toHaveCount(1)
  const group = expenseGroup(page, 1)
  await expect(
    group.getByLabel('Concepto del gasto', { exact: true }),
    'el concepto sigue ahí',
  ).toHaveValue(expense.concept)
  await expect(group.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4.000')
  await expect(tripSelect(page, 1), 'el gasto quedó sin flete').toHaveValue('')

  // Y el editor del flete ya no lo tiene: vuelve a ofrecer solo la fila vacía de siempre.
  await openOnlyTrip(page)

  const tripExpenses = page.getByRole('group', { name: /^Gasto \d+$/ })
  await expect(tripExpenses, 'el gasto salió del flete').toHaveCount(1)
  await expect(tripExpenses.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('')
  await expect(tripExpenses.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('')
  await expect(tripExpenses.getByLabel('Fecha del gasto', { exact: true })).toHaveValue(trip.date)
})

/**
 * E4 (CA5). Eliminar un gasto general pregunta antes: Cancelar y Escape no borran nada, confirmar lo
 * saca de la pantalla y el borrado llega a lo guardado recién con «Guardar gastos».
 *
 * Las tres ramas importan por separado, igual que en el editor del flete: Cancelar es un botón,
 * Escape es el otro camino del diálogo, y confirmar es el único que borra. Y borrar acá es solo
 * sacarlo de la lista que se está editando: lo guardado cambia al guardar, no al confirmar, así que
 * la prueba termina guardando y reabriendo para afirmar sobre lo escrito y no sobre lo dibujado.
 */
test('eliminar un gasto general pregunta antes y solo se guarda al guardar', async ({ page }) => {
  // Dos gastos guardados, que es lo que permite ver que el que sale no se lleva al otro.
  await page.goto('/gastos')
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 1, expense)
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 2, secondExpense)
  await saveAndReopen(page)

  const confirmation = page.getByRole('dialog')
  await expect(savedRows(page), 'los dos gastos quedaron guardados').toHaveCount(2)

  // Cancelar: pregunta, y el gasto se queda tal como estaba.
  await deleteButton(page, 2).click()
  await expect(confirmation, 'pregunta antes de borrar').toBeVisible()
  await expect(confirmation).toHaveAccessibleName('¿Eliminar Gasto 2?')
  await confirmation.getByRole('button', { name: 'Cancelar' }).click()
  await expect(confirmation).toBeHidden()
  await expect(savedRows(page), 'Cancelar no borra nada').toHaveCount(2)
  await expect(
    expenseGroup(page, 2).getByLabel('Concepto del gasto', { exact: true }),
    'el gasto que se iba a borrar sigue con su concepto',
  ).toHaveValue(secondExpense.concept)

  // Escape: tampoco.
  await deleteButton(page, 2).click()
  await expect(confirmation).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(confirmation).toBeHidden()
  await expect(savedRows(page), 'Escape no borra nada').toHaveCount(2)

  // Confirmar: sale de la pantalla ese gasto y solo ese, todavía sin guardar.
  await deleteButton(page, 2).click()
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Sí, eliminar gasto' }).click()
  await expect(confirmation).toBeHidden()
  await expect(savedRows(page), 'el gasto confirmado sale de la lista').toHaveCount(1)
  await expect(
    expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true }),
    'el otro gasto sigue en la lista',
  ).toHaveValue(expense.concept)

  // Y el borrado llega a lo guardado con «Guardar gastos»: al reabrir queda uno, con sus datos.
  await saveAndReopen(page)
  await expect(savedRows(page), 'el gasto borrado no vuelve al reabrir').toHaveCount(1)

  const group = expenseGroup(page, 1)
  await expect(group.getByLabel('Fecha del gasto', { exact: true })).toHaveValue(expense.date)
  await expect(group.getByLabel('Concepto del gasto', { exact: true })).toHaveValue(expense.concept)
  await expect(group.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4.000')
})

/**
 * E5 (CA4). Un gasto general sin monto queda «por completar», nunca como cero.
 *
 * La fecha y el concepto alcanzan para guardar el gasto: lo que falta es cuánto, y eso se escribe
 * después. Si el vacío se convirtiera en `0`, el gasto restaría cero pesos en la Historia 4 y el
 * chofer no tendría cómo notar que le falta un dato; por eso se afirma el vacío, que no sea `0` y
 * que la casilla siga invitando a completarlo.
 */
test('guardar un gasto general sin monto lo deja por completar, no como cero', async ({ page }) => {
  await page.goto('/gastos')
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 1, { date: expense.date, concept: expense.concept, amount: '' })
  await saveAndReopen(page)

  // El gasto se guardó igual: lo que le falta es el monto, no el gasto.
  await expect(savedRows(page)).toHaveCount(1)

  const group = expenseGroup(page, 1)
  const amount = group.getByLabel('Monto del gasto (CLP)', { exact: true })

  await expect(
    group.getByLabel('Concepto del gasto', { exact: true }),
    'el concepto quedó guardado',
  ).toHaveValue(expense.concept)
  await expect(amount, 'el monto sigue por completar').toHaveValue('')
  await expect(amount, 'el monto no se rellenó con cero').not.toHaveValue('0')
  await expect(amount, 'la casilla invita a completarlo').toHaveAttribute(
    'placeholder',
    'Por completar',
  )
})

/**
 * E6 (R3-003 de la revisión nativa). Un gasto con flete y sin fecha propia se lee con la fecha del
 * viaje, y quitarle el flete lo devuelve al tramo «Fecha por completar».
 *
 * La fecha vacía del gasto significa «no la completé», no «no hay fecha»: el editor del flete ya la
 * resuelve con la del viaje y esta pantalla tiene que leerlo igual, o el mismo gasto aparecería
 * completo en el flete y por completar acá. Que al quitarle el flete vuelva al tramo sin fecha es
 * la prueba de que lo guardado sigue siendo `''` y no la fecha del viaje copiada al gasto.
 */
test('un gasto con flete y sin fecha propia se lee con la fecha del flete', async ({ page }) => {
  await createTrip(page)

  // El gasto se anota sin fecha —solo concepto y monto— y se le asigna el flete.
  await page.goto('/gastos')
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await expenseGroup(page, 1)
    .getByLabel('Concepto del gasto', { exact: true })
    .fill(undatedExpense.concept)
  await expenseGroup(page, 1)
    .getByLabel('Monto del gasto (CLP)', { exact: true })
    .fill(undatedExpense.amount)
  await tripSelect(page, 1).selectOption({ label: tripOption })

  await saveAndReopen(page)

  // Con flete y sin fecha propia, el gasto se lee con la del viaje y no queda por completar.
  await expect(savedRows(page), 'el gasto quedó guardado').toHaveCount(1)
  await expect(undatedTitle(page), 'el gasto no quedó por completar').toHaveCount(0)
  await expect(undatedRows(page), 'no hay tramo sin fecha').toHaveCount(0)
  await expect(dateField(page, 1), 'la casilla muestra la fecha del flete').toHaveValue(trip.date)

  // Se le quita el flete: vuelve a no tener fecha efectiva y cae bajo su propio encabezado.
  await tripSelect(page, 1).selectOption({ label: 'Sin flete' })
  await saveAndReopen(page)

  await expect(undatedTitle(page), 'sin flete el gasto queda por completar').toBeVisible()
  await expect(undatedRows(page), 'el gasto volvió al tramo sin fecha').toHaveCount(1)
  await expect(dateField(page, 1), 'la casilla vuelve a estar vacía').toHaveValue('')
})

/**
 * E7 (R3-003 de la revisión nativa). Escribir una fecha propia en un gasto con flete la guarda: el
 * gasto deja de seguir la del viaje y al volver a abrir la casilla muestra la que se escribió.
 *
 * Es la otra mitad de la regla: mientras la fecha esté vacía la fila sigue al flete, y escribir en
 * la casilla la desata. Si la fecha propia no sobreviviera al guardado, el gasto volvería a mostrar
 * la del viaje y el chofer perdería el dato que escribió.
 */
test('escribir una fecha propia en un gasto con flete la conserva al reabrir', async ({ page }) => {
  await createTrip(page)

  await page.goto('/gastos')
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await expenseGroup(page, 1)
    .getByLabel('Concepto del gasto', { exact: true })
    .fill(undatedExpense.concept)
  await expenseGroup(page, 1)
    .getByLabel('Monto del gasto (CLP)', { exact: true })
    .fill(undatedExpense.amount)
  await tripSelect(page, 1).selectOption({ label: tripOption })

  // Mientras no tenga fecha propia, la fila sigue a la del flete.
  await expect(dateField(page, 1), 'la casilla sigue la fecha del flete').toHaveValue(trip.date)

  // Se escribe una fecha propia: la casilla la muestra y ya no sigue al viaje.
  await dateField(page, 1).fill(ownDate)
  await expect(dateField(page, 1), 'la casilla muestra la fecha escrita').toHaveValue(ownDate)

  await saveAndReopen(page)

  await expect(savedRows(page), 'el gasto quedó guardado').toHaveCount(1)
  await expect(dateField(page, 1), 'la fecha propia sobrevive al guardado').toHaveValue(ownDate)
  await expect(undatedTitle(page), 'el gasto tiene fecha propia').toHaveCount(0)
})

/**
 * E8 (R3-004 de la revisión nativa). Corregir la fecha, el concepto y el monto de un gasto ya
 * guardado conserva los tres valores nuevos al reabrir la pantalla.
 *
 * La corrección de un gasto general se escribe por un camino distinto al del alta: el concepto y el
 * monto llegan al casillero por `defaultValue` —lo que se teclea no se reformatea— y la lista se
 * escribe entera con `replaceAll`. Sin esta prueba, corregir un gasto guardado podía quedarse en la
 * pantalla y no llegar nunca al almacén.
 */
test('corregir un gasto guardado conserva sus tres datos nuevos', async ({ page }) => {
  await page.goto('/gastos')
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 1, expense)
  await saveAndReopen(page)

  // Los tres datos guardados con los que arranca la corrección.
  await expect(dateField(page, 1)).toHaveValue(expense.date)
  await expect(
    expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true }),
  ).toHaveValue(expense.concept)
  await expect(
    expenseGroup(page, 1).getByLabel('Monto del gasto (CLP)', { exact: true }),
  ).toHaveValue('4.000')

  await fillExpense(page, 1, correctedExpense)
  await saveAndReopen(page)

  await expect(dateField(page, 1), 'la fecha corregida quedó guardada').toHaveValue(
    correctedExpense.date,
  )
  await expect(
    expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true }),
    'el concepto corregido quedó guardado',
  ).toHaveValue(correctedExpense.concept)
  await expect(
    expenseGroup(page, 1).getByLabel('Monto del gasto (CLP)', { exact: true }),
    'el monto corregido quedó guardado',
  ).toHaveValue('13.500')
})

/**
 * R1-001, R3-002 y R4-002 de la revisión: borrar un gasto recién guardado, en la misma sesión.
 *
 * La pantalla calcula qué borrar comparando contra lo que había al abrirse. Si esa referencia no
 * avanza después de guardar, el gasto que se agregó y se guardó en esta sesión no está en ella: el
 * borrado se confirma en pantalla, pero el almacén lo conserva y el gasto vuelve al recargar.
 */
test('borrar un gasto guardado en esta misma sesión lo borra de verdad', async ({ page }) => {
  await page.goto('/gastos')
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await fillExpense(page, 1, expense)
  await page.getByRole('button', { name: 'Guardar gastos' }).click()

  await expect(expenseGroup(page, 1)).toBeVisible()

  await deleteButton(page, 1).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sí, eliminar gasto' }).click()
  await page.getByRole('button', { name: 'Guardar gastos' }).click()

  await page.reload()
  await expect(page.getByRole('main').getByRole('listitem'), 'no vuelve al recargar').toHaveCount(0)
})
