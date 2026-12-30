import { expect, test, type APIRequestContext, type Page } from '../fixtures'
import {
  advanceGroup,
  expandSection,
  expenseGroup,
  fillExpense,
  openTripEditor,
  saveTripAndReturnToList,
  seedApiTripsWithExpenses,
  seedTrip,
  selectTripTab,
} from '../support'

test.use({ viewport: { width: 390, height: 844 } })

/**
 * Gastos del flete — bordes y casos legados/transitorios (G6–G8 y cancelación desde el fondo).
 *
 * Historia 3a — Gastos del flete (`plan.md`, «Historia 3a — Gastos del flete»).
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
const expense = { category: 'Peajes', amount: '4000' } as const

/** Una fecha distinta de la del flete para probar que la fecha del gasto la sigue. */
const movedTripDate = '2026-06-15'

/** Categoría y monto corregidos del segundo gasto. */
const correctedExpense = {
  category: 'Repuestos',
  amount: '13500',
} as const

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
 * G6 (CA5). Guardar un gasto sin monto y mostrarlo «por completar», no como cero.
 *
 * Un gasto de cero pesos no existe: el vacío significa «todavía no sé cuánto». Si esa diferencia se
 * perdiera, el saldo de la Historia 4 restaría un gasto que nadie hizo, que es peor que no restar
 * nada. La prueba afirma el valor vacío y además que no sea `0`, en los dos sentidos.
 */
test('guardar un gasto sin monto y mostrarlo por completar, no como cero', async ({ page, request }) => {
  await openSavedTrip(page, request)
  await fillExpense(page, 1, { category: expense.category, amount: '' })

  await saveAndReopen(page)

  // El gasto se guarda igual: lo que le falta es el monto, no el gasto.
  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(1)
  await expect(expenseGroup(page, 1).getByLabel('Categoría del gasto', { exact: true })).toHaveValue(
    'toll',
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
 * G7. El gasto nuevo sigue a la fecha del flete y su fecha es de solo lectura.
 *
 * La fecha no es un valor inicial congelado: mientras el gasto no tenga una propia, la fila sigue a
 * la fecha del viaje, porque lo normal es anotar el flete primero y los gastos después.
 *
 * La prueba mira también lo guardado, y ahí está lo fino: la fecha propuesta **no se guarda** en el
 * gasto. `''` significa «no la completé» y la pantalla la resuelve con la del flete, así que un
 * flete viejo con filas sin fecha propia sigue mostrando la fecha correcta después de recargar.
 */
test('el gasto nuevo sigue a la fecha del flete y su fecha es de solo lectura', async ({ page, request }) => {
  await openSavedTrip(page, request)

  const deliveryDate = page.getByLabel('Fecha de entrega', { exact: true })
  const firstDate = expenseGroup(page, 1).getByLabel('Fecha del gasto', { exact: true })
  const secondDate = expenseGroup(page, 2).getByLabel('Fecha del gasto', { exact: true })

  // La primera fila sigue a la fecha de entrega del viaje, que se escribió después de que la fila
  // existiera (S10: la fecha de inicio ya no es el respaldo del gasto).
  await expect(firstDate).toHaveValue('14-06-2026')
  await expect(firstDate).toHaveAttribute('readonly', '')

  await selectTripTab(page, 'Datos del flete')
  await deliveryDate.fill(movedTripDate)
  await selectTripTab(page, 'Gastos del flete')
  await expect(firstDate).toHaveValue('15-06-2026')

  // Al agregar otro gasto, la fecha de entrega también es la propuesta.
  await page.getByRole('button', { name: 'Agregar otro gasto' }).click()
  await expect(secondDate).toHaveValue('15-06-2026')

  await fillExpense(page, 2, {
    category: correctedExpense.category,
    amount: correctedExpense.amount,
  })
  await fillExpense(page, 1, { category: expense.category, amount: expense.amount })
  await selectTripTab(page, 'Datos del flete')
  await deliveryDate.fill('2026-06-20')
  await selectTripTab(page, 'Gastos del flete')
  await expect(secondDate).toHaveValue('20-06-2026')
  await expect(firstDate).toHaveValue('20-06-2026')

  await saveAndReopen(page)

  const storedResponse = await request.get(`/trips/${localTripId}`)
  expect(storedResponse.status()).toBe(200)
  const stored = (await storedResponse.json()) as { date: string; deliveryDate: string | null }
  expect(stored.date).toBe('2026-06-14')
  expect(stored.deliveryDate).toBe('2026-06-20')

  await expect(expenseGroup(page, 1).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    '20-06-2026',
  )
  await expect(expenseGroup(page, 2).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    '20-06-2026',
  )
})

/**
 * G8. Abrir un flete guardado antes de los gastos sin perder sus datos ni inventar gastos.
 *
 * Es el borde de dato guardado de esta historia: `expenses` es una clave nueva dentro del flete, y
 * una lectura que la exigiera dejaría ilegible el flete que el chofer ya tenía. Se siembra la API
 * con la forma exacta que dejaba la versión anterior —con abonos y sin gastos—, porque es un dato
 * que la interfaz de hoy no puede producir.
 *
 * Se afirma además que guardarlo no inventa un gasto: la fila vacía se descarta, igual que en los
 * abonos, así que un viaje sin gastos sigue sin gastos después de pasar por el editor.
 */
test('abrir un flete guardado antes de los gastos sin perder sus datos ni inventar gastos', async ({
  page,
  request,
}) => {
  /** Un flete con la forma de la Historia 2: diez campos, abonos y ninguna clave `expenses`. */
  const legacy = {
    id: 'viejo-sin-gastos',
    date: '2026-04-20',
    deliveryDate: '2026-04-20',
    guide: '8802',
    origin: 'San Antonio',
    destination: 'Rancagua',
    product: 'ca-24 Asfalto',
    weight: 31000,
    departure: '06:15',
    arrival: '11:40',
    notes: 'Pesaje en balanza norte',
    advances: [
      {
        id: 'abono-1',
        date: '2026-04-20',
        concept: 'Peaje y petróleo',
        amount: 160000,
        category: 'other',
      },
    ],
  } as const

  await seedApiTripsWithExpenses(page, request, [seedTrip(legacy)])
  await openTripEditor(page, legacy.id)

  // Los datos del viaje y su abono, intactos.
  await expect(page.getByLabel('Fecha', { exact: true })).toHaveValue(legacy.date)
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue(legacy.destination)
  await expect(page.getByLabel('Toneladas', { exact: true })).toHaveValue('31,00')
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue(legacy.notes)
  await selectTripTab(page, 'Abonos del flete')
  await expect(
    advanceGroup(page, 1).getByLabel('Monto recibido (CLP)', { exact: true }),
  ).toHaveValue('160.000')

  // Sin gastos guardados el editor ofrece la fila vacía de siempre, con la fecha del viaje propuesta.
  await selectTripTab(page, 'Gastos del flete')
  const expensesShown = page.getByRole('group', { name: /^Gasto \d+$/ })
  await expect(expensesShown).toHaveCount(1)
  await expect(expenseGroup(page, 1).getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue(
    '',
  )
  await expect(expenseGroup(page, 1).getByLabel('Fecha del gasto', { exact: true })).toHaveValue(
    '20-04-2026',
  )

  // Guardar el flete viejo no le inventa un gasto ni le borra lo que tenía.
  await saveTripAndReturnToList(page)
  await openTripEditor(page, legacy.id)
  await selectTripTab(page, 'Gastos del flete')

  await expect(expensesShown).toHaveCount(1)
  const emptyCategory = expenseGroup(page, 1).getByLabel('Categoría del gasto', { exact: true })
  await expect(emptyCategory).toHaveValue('')
  await expect(emptyCategory.locator('option:checked')).toHaveText('Selecciona una categoría')
  await expect(emptyCategory.locator('option').first()).toBeDisabled()
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue(legacy.notes)

  const storedResponse = await request.get(`/trips/${legacy.id}`)
  expect(storedResponse.status()).toBe(200)
  const stored = (await storedResponse.json()) as {
    date: string
    destination: string
    weight: number
    notes: string
  }
  expect(stored.date).toBe(legacy.date)
  expect(stored.destination).toBe(legacy.destination)
  expect(stored.weight).toBe(legacy.weight)
  expect(stored.notes).toBe(legacy.notes)
})

test('descartar la eliminación desde el fondo conserva el gasto guardado', async ({ page, request }) => {
  await openSavedTrip(page, request)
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
  await expect(expenseGroup(page, 1).getByLabel('Categoría del gasto', { exact: true })).toHaveValue(
    'toll',
  )

  await saveTripAndReturnToList(page)
  await openSeededEditor(page)
  await selectTripTab(page, 'Gastos del flete')
  await expect(expenseRows).toHaveCount(1)
  await expect(expenseGroup(page, 1).getByLabel('Categoría del gasto', { exact: true })).toHaveValue(
    'toll',
  )
})
