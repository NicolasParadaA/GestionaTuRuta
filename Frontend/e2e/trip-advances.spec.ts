import { expect, test, type Page } from '@playwright/test'

/**
 * A1 y A2 (CA1): los abonos anotados dentro del flete vuelven a verse, con sus datos, al volver a
 * abrir ese flete, y un viaje puede llevar más de uno.
 *
 * Recorrido completo por la interfaz: inicio → «Nuevo flete» → fecha y destino del flete → los
 * datos de cada abono → «Guardar avance» → «Mis fletes» → abrir el flete desde su propia fila.
 * Nunca se escribe la URL a mano ni se lee `localStorage`.
 *
 * Los campos del abono llevan en su rótulo la palabra «abono» a propósito: el flete ya tiene una
 * «Fecha», y dos controles con el mismo nombre accesible dejan ambiguas las búsquedas por nombre
 * —incluidas las de las pruebas que ya existen—. El grupo «Abono 1» es el `fieldset` que reúne
 * los tres datos de ese abono, así que también se puede acotar por ahí.
 *
 * El monto se afirma como «150.000» y no como «150000»: la pantalla lo lee en es-CL, con el punto
 * de miles del artboard. El número guardado es el mismo.
 */

/** El flete con el que se guarda: alcanza con fecha y destino para identificarlo en la lista. */
const trip = {
  date: '2026-05-14',
  destination: 'Rancagua',
} as const

/** Los tres datos de un abono, tal como se escriben en el formulario. */
type AdvanceFields = { date: string; concept: string; amount: string }

/** El abono tal como lo escribe el chofer. */
const advance: AdvanceFields = {
  date: '2026-05-14',
  concept: 'Peaje y petróleo',
  amount: '150000',
}

/** El segundo abono del mismo viaje: otro depósito, para otro gasto. */
const secondAdvance: AdvanceFields = {
  date: '2026-05-15',
  concept: 'Alimentación',
  amount: '40000',
}

/** El bloque de un abono: el grupo `fieldset` que reúne sus tres datos. */
const advanceGroup = (page: Page, position: number) =>
  page.getByRole('group', { name: `Abono ${position}` })

/** El primer abono. */
const firstAdvance = (page: Page) => advanceGroup(page, 1)

/** Escribe los tres datos de un abono en el grupo que le corresponde. */
async function fillAdvance(page: Page, position: number, data: AdvanceFields): Promise<void> {
  const group = advanceGroup(page, position)
  await group.getByLabel('Fecha del abono', { exact: true }).fill(data.date)
  await group.getByLabel('Concepto del abono', { exact: true }).fill(data.concept)
  await group.getByLabel('Monto recibido (CLP)', { exact: true }).fill(data.amount)
}

test('anotar un abono en un flete y verlo al volver a abrirlo', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await expect(page).toHaveURL('/fletes/nuevo')

  await page.getByLabel('Fecha', { exact: true }).fill(trip.date)
  await page.getByLabel('Destino', { exact: true }).fill(trip.destination)

  // Un flete nuevo ofrece el bloque del abono desde el principio: no hay que agregarlo.
  const abono = firstAdvance(page)
  await expect(abono, 'el bloque del abono').toBeVisible()

  await abono.getByLabel('Fecha del abono', { exact: true }).fill(advance.date)
  await abono.getByLabel('Concepto del abono', { exact: true }).fill(advance.concept)
  await abono.getByLabel('Monto recibido (CLP)', { exact: true }).fill(advance.amount)

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  // El flete se abre por el enlace de su propia fila, como lo haría el chofer.
  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)
  await trips.first().getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  const reopened = firstAdvance(page)
  await expect(reopened, 'el bloque del abono al reabrir el flete').toBeVisible()
  await expect(reopened.getByLabel('Fecha del abono', { exact: true })).toHaveValue(advance.date)
  await expect(reopened.getByLabel('Concepto del abono', { exact: true })).toHaveValue(advance.concept)
  await expect(reopened.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('150.000')
})

/**
 * A2 (CA1, segunda mitad): un viaje puede llevar más de un abono, y los dos sobreviven a guardar
 * y volver a abrir el flete.
 *
 * El segundo se agrega con el botón «Agregar otro abono» y se numera solo: «Abono 2». Al reabrir
 * se afirman **exactamente dos** grupos, porque una fila vacía de más —la que el formulario ofrece
 * al empezar— sería un abono fantasma que nadie anotó y rompería la lista al sumar plata.
 */
test('anotar dos abonos en el mismo flete y conservar ambos', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await expect(page).toHaveURL('/fletes/nuevo')

  await page.getByLabel('Fecha', { exact: true }).fill(trip.date)
  await page.getByLabel('Destino', { exact: true }).fill(trip.destination)

  await fillAdvance(page, 1, advance)

  await page.getByRole('button', { name: 'Agregar otro abono' }).click()
  await fillAdvance(page, 2, secondAdvance)

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)
  await trips.first().getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  // Dos abonos y ninguno más: el flete no guarda la fila vacía con la que arrancó.
  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(2)

  const reopenedFirst = advanceGroup(page, 1)
  await expect(reopenedFirst.getByLabel('Fecha del abono', { exact: true })).toHaveValue(advance.date)
  await expect(reopenedFirst.getByLabel('Concepto del abono', { exact: true })).toHaveValue(
    advance.concept,
  )
  await expect(reopenedFirst.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue(
    '150.000',
  )

  const reopenedSecond = advanceGroup(page, 2)
  await expect(reopenedSecond.getByLabel('Fecha del abono', { exact: true })).toHaveValue(
    secondAdvance.date,
  )
  await expect(reopenedSecond.getByLabel('Concepto del abono', { exact: true })).toHaveValue(
    secondAdvance.concept,
  )
  await expect(reopenedSecond.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue(
    '40.000',
  )
})

/**
 * A3 (CA2): después de recargar, los abonos siguen ahí con sus datos.
 *
 * A1 ya los lee del almacenamiento al reabrir el flete dentro de la misma visita. Lo que agrega
 * esta prueba es volver a abrir la aplicación: la página se recarga **dos veces**, una sobre el
 * listado y otra sobre la dirección del flete abierto. Un guardado que viviera en memoria pasaría
 * A1 y fallaría aquí; un guardado que solo conservara el primer abono también.
 */
test('recuperar los abonos y sus datos después de recargar', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await expect(page).toHaveURL('/fletes/nuevo')

  await page.getByLabel('Fecha', { exact: true }).fill(trip.date)
  await page.getByLabel('Destino', { exact: true }).fill(trip.destination)
  await fillAdvance(page, 1, advance)
  await page.getByRole('button', { name: 'Agregar otro abono' }).click()
  await fillAdvance(page, 2, secondAdvance)

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  // Primera recarga: sobre el listado, como volver a abrir la aplicación.
  await page.reload()

  const trips = page.getByRole('listitem')
  await expect(trips, 'el flete después de recargar').toHaveCount(1)
  await trips.first().getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  // Segunda recarga: sobre la dirección del flete abierto.
  await page.reload()

  await expect(page.getByRole('group', { name: /^Abono \d+$/ }), 'los abonos guardados').toHaveCount(
    2,
  )

  const first = advanceGroup(page, 1)
  await expect(first.getByLabel('Fecha del abono', { exact: true })).toHaveValue(advance.date)
  await expect(first.getByLabel('Concepto del abono', { exact: true })).toHaveValue(advance.concept)
  await expect(first.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('150.000')

  const second = advanceGroup(page, 2)
  await expect(second.getByLabel('Fecha del abono', { exact: true })).toHaveValue(
    secondAdvance.date,
  )
  await expect(second.getByLabel('Concepto del abono', { exact: true })).toHaveValue(
    secondAdvance.concept,
  )
  await expect(second.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('40.000')
})
