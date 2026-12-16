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

/** Expande la sección colapsada del acordeón antes de editar una fila nueva. */
async function expandSection(page: Page, action: string): Promise<void> {
  await page.getByRole('heading', { name: 'Datos del flete' }).waitFor()
  const button = page.getByRole('button', { name: action, exact: true })
  if ((await button.count()) > 0) await button.click()
}

/** Escribe los tres datos de un abono en el grupo que le corresponde. */
async function fillAdvance(page: Page, position: number, data: AdvanceFields): Promise<void> {
  await expandSection(page, '+ Abono')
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

  // El flete nuevo parte con el acordeón colapsado: + Abono despliega la sección.
  await page.getByRole('button', { name: '+ Abono', exact: true }).click()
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

/**
 * A4 (CA3): corregir el monto de un abono ya guardado lo actualiza y no lo duplica.
 *
 * El viaje se guarda con dos abonos para que la prueba distinga lo que tiene que pasar de lo que
 * no: se corrige **uno**, ese monto cambia, y el otro abono sigue exactamente como estaba.
 *
 * «No duplicar» tiene dos formas y se afirman las dos: no aparece un tercer abono en el flete, y
 * el flete sigue siendo uno solo en la lista — corregir no anota un viaje nuevo.
 */
test('corregir el monto de un abono sin duplicarlo', async ({ page }) => {
  /** El monto corregido del segundo abono. */
  const correctedAmount = '180000'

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

  // Se corrige un solo dato de un solo abono.
  await advanceGroup(page, 2)
    .getByLabel('Monto recibido (CLP)', { exact: true })
    .fill(correctedAmount)

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  // El flete sigue siendo el mismo y sigue siendo uno.
  await expect(trips, 'corregir no anota un flete nuevo').toHaveCount(1)
  await trips.first().getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  // Dos abonos, no tres: el corregido se actualiza en su lugar.
  await expect(
    page.getByRole('group', { name: /^Abono \d+$/ }),
    'corregir no anota un abono nuevo',
  ).toHaveCount(2)

  // El monto corregido se ve, y el abono que nadie tocó sigue igual.
  await expect(
    advanceGroup(page, 2).getByLabel('Monto recibido (CLP)', { exact: true }),
    'el monto corregido',
  ).toHaveValue('180.000')
  await expect(
    advanceGroup(page, 1).getByLabel('Monto recibido (CLP)', { exact: true }),
    'el monto del abono que no se tocó',
  ).toHaveValue('150.000')
})

/**
 * A5 (CA4, primera mitad): eliminar un abono pide confirmación, y cancelar lo deja tal como estaba.
 *
 * Cancelar tiene que dejar el abono **con sus datos**, no vacío ni a medio borrar; por eso no
alcanza con mirar que el grupo siga a la vista: se guarda el flete, se vuelve a abrir y se afirma
 * lo mismo. Un «cancelar» que ya hubiera sacado el abono del estado pasaría la primera mirada y
 * fallaría aquí.
 */
test('cancelar la eliminación de un abono y conservarlo tal como estaba', async ({ page }) => {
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

  // Eliminar pide confirmación, y la confirmación dice de qué abono se trata.
  await advanceGroup(page, 1).getByRole('button', { name: 'Eliminar abono 1' }).click()

  const confirmation = page.getByRole('dialog')
  await expect(confirmation, 'la confirmación de eliminación').toBeVisible()
  await expect(confirmation, 'la confirmación nombra el abono').toContainText('Abono 1')

  await confirmation.getByRole('button', { name: 'Cancelar' }).click()
  await expect(confirmation).toBeHidden()

  // Cancelar no borra: el abono sigue a la vista con sus tres datos.
  const kept = advanceGroup(page, 1)
  await expect(kept.getByLabel('Fecha del abono', { exact: true })).toHaveValue(advance.date)
  await expect(kept.getByLabel('Concepto del abono', { exact: true })).toHaveValue(advance.concept)
  await expect(kept.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('150.000')

  // Y sigue guardado: se guarda el flete, se vuelve a abrir y está igual.
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await trips.first().getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(2)
  await expect(
    advanceGroup(page, 1).getByLabel('Monto recibido (CLP)', { exact: true }),
    'el monto del abono cancelado',
  ).toHaveValue('150.000')
})

/**
 * A6 (CA4, segunda mitad): eliminar un abono lo saca de verdad, deja intactos a los demás y no
 * vuelve al recargar.
 *
 * Se borra **el primero** de dos, no el último: así la prueba muestra que la lista se reacomoda y
 * que el que sobrevive conserva sus tres datos, en vez de que «eliminar» vacíe el flete o se lleve
 * el abono equivocado. Después se guarda, se vuelve a abrir, se recarga y se afirma lo mismo: un
 * abono borrado que solo se hubiera sacado de la pantalla reaparecería aquí.
 */
test('eliminar un abono deja intactos los demás y no vuelve al recargar', async ({ page }) => {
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

  await advanceGroup(page, 1).getByRole('button', { name: 'Eliminar abono 1' }).click()

  const confirmation = page.getByRole('dialog')
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Sí, eliminar abono' }).click()
  await expect(confirmation).toBeHidden()

  // Queda uno solo —el segundo, renumerado «Abono 1»— y con sus tres datos.
  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(1)

  const survivor = advanceGroup(page, 1)
  await expect(survivor.getByLabel('Fecha del abono', { exact: true })).toHaveValue(
    secondAdvance.date,
  )
  await expect(survivor.getByLabel('Concepto del abono', { exact: true })).toHaveValue(
    secondAdvance.concept,
  )
  await expect(survivor.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('40.000')

  // Guardado y vuelto a abrir: un folio menos, y el que queda es el mismo.
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await trips.first().getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  // Y después de recargar sigue habiendo uno: el borrado no vuelve.
  await page.reload()
  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(1)
  await expect(
    advanceGroup(page, 1).getByLabel('Monto recibido (CLP)', { exact: true }),
    'el abono que sobrevivió',
  ).toHaveValue('40.000')
})

/**
 * A7 (decisión sobre el monto opcional): un abono se puede guardar sin monto, y al volver a
 * abrirlo el monto sigue en blanco —«por completar»—, no en cero pesos.
 *
 * La diferencia importa: `0` es un dato —un depósito de cero pesos, que suma cero al saldo y
 * parece escrito a propósito— y el vacío es «todavía no lo sé». El abono existe igual, porque
 * tiene fecha y concepto; lo que falta es la plata. Se afirma después de guardar, de reabrir y de
 * recargar: un monto que se rellenara con cero al leer del almacenamiento pasaría la primera
 * mirada y fallaría en la última.
 */
test('guardar un abono sin monto y mostrarlo por completar, no como cero', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await expect(page).toHaveURL('/fletes/nuevo')

  await page.getByLabel('Fecha', { exact: true }).fill(trip.date)
  await page.getByLabel('Destino', { exact: true }).fill(trip.destination)

  // Fecha y concepto, sin tocar el monto.
  await page.getByRole('button', { name: '+ Abono', exact: true }).click()
  const abono = firstAdvance(page)
  await abono.getByLabel('Fecha del abono', { exact: true }).fill(advance.date)
  await abono.getByLabel('Concepto del abono', { exact: true }).fill(advance.concept)
  await expect(abono.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('')

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)
  await trips.first().getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  await page.reload()

  // El abono está, con lo que se anotó y con el monto todavía en blanco.
  const recovered = firstAdvance(page)
  await expect(recovered.getByLabel('Concepto del abono', { exact: true })).toHaveValue(
    advance.concept,
  )

  const amount = recovered.getByLabel('Monto recibido (CLP)', { exact: true })
  await expect(amount, 'el monto sigue por completar').toHaveValue('')
  await expect(amount, 'el monto no se rellenó con cero').not.toHaveValue('0')
})

/**
 * Las pruebas que siguen salieron de una revisión independiente del bloque de abonos, que encontró
 * tres huecos en las siete anteriores. No cambian el código: fijan conductas que ya funcionaban y
 * que nadie habría notado si se rompían.
 *
 * Son las únicas que tocan el almacenamiento, y solo para **escribirlo**: hay datos que la interfaz
 * no puede producir —un flete guardado por una versión anterior, un abono roto a mano— y son justo
 * los que hay que probar. Leer `localStorage` para afirmar sigue estando fuera: las afirmaciones se
 * hacen sobre lo que muestra la pantalla.
 */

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
 * A8 (compatibilidad, plan.md «Compatibilidad con lo ya guardado»): un flete guardado antes de esta
 * historia se abre con sus nueve datos intactos, sin abonos, y guardarlo no los pierde.
 *
 * Es la prueba del riesgo de dato guardado: la lista de abonos es una clave nueva dentro del flete,
 * y una lectura que la exigiera dejaría ilegibles los fletes que el chofer ya tenía.
 */
test('abrir un flete guardado antes de los abonos sin perder sus datos', async ({ page }) => {
  /** Un flete tal como lo dejaba la versión anterior: diez campos, sin `advances`. */
  const legacy = {
    id: 'viejo-1',
    date: '2026-05-01',
    guide: '4421',
    origin: 'Maipú',
    destination: 'Rancagua',
    product: 'ca-24 Asfalto',
    weight: 28000,
    departure: '07:30',
    arrival: '12:00',
    notes: 'Descarga en patio',
  } as const

  await seed(page, [legacy])

  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/viejo-1\/editar$/)

  await expect(page.getByLabel('Fecha', { exact: true })).toHaveValue(legacy.date)
  await expect(page.getByLabel('N.º de guía', { exact: true })).toHaveValue(legacy.guide)
  await expect(page.getByLabel('Origen', { exact: true })).toHaveValue(legacy.origin)
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue(legacy.destination)
  await expect(page.getByLabel('Producto', { exact: true })).toHaveValue(legacy.product)
  await expect(page.getByLabel('Kilos (kg)', { exact: true })).toHaveValue('28.000')
  await expect(page.getByLabel('Hora de salida', { exact: true })).toHaveValue(legacy.departure)
  await expect(page.getByLabel('Hora de llegada', { exact: true })).toHaveValue(legacy.arrival)
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue(legacy.notes)

  // Sin abonos guardados el editor parte colapsado y, al expandir, ofrece la fila vacía de siempre.
  await page.getByRole('button', { name: '+ Abono', exact: true }).click()
  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(1)
  await expect(firstAdvance(page).getByLabel('Concepto del abono', { exact: true })).toHaveValue('')

  // Guardar el flete viejo no le borra nada ni le inventa un abono.
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await expect(page.getByRole('listitem')).toHaveCount(1)

  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue(legacy.notes)
  await page.getByRole('button', { name: '+ Abono', exact: true }).click()
  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(1)
})

/**
 * A9 (compatibilidad): un abono guardado con datos rotos se descarta sin llevarse a los buenos, ni
 * al leer ni al volver a guardar.
 *
 * Un almacén de navegador no es un esquema: alguien puede editarlo a mano. La promesa del adaptador
 * es que una entrada mala no rompe la lista buena, y esta prueba la fija en la única clave nueva.
 */
test('descartar un abono guardado con datos rotos sin perder los buenos', async ({ page }) => {
  await seed(page, [
    {
      id: 'roto-1',
      date: '2026-05-02',
      guide: '',
      origin: 'Quintero',
      destination: 'Santiago',
      product: '',
      weight: null,
      departure: '',
      arrival: '',
      notes: '',
      advances: [
        { date: '2026-05-02' }, // sin identidad: no es un abono
        { id: 'bueno-1', date: '2026-05-02', concept: 'Peaje y petróleo', amount: 150000 },
        null,
        { id: 'roto-2', amount: 'no es un número' },
      ],
    },
  ])

  await page.getByRole('link', { name: /^Abrir flete/ }).click()

  const survived = advanceGroup(page, 1)
  await expect(survived.getByLabel('Fecha del abono', { exact: true })).toHaveValue('2026-05-02')
  await expect(survived.getByLabel('Concepto del abono', { exact: true })).toHaveValue(
    'Peaje y petróleo',
  )
  await expect(survived.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('150.000')

  // Guardar y reabrir tampoco se lleva el bueno ni convierte la basura en dato.
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()

  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(1)
  await expect(
    advanceGroup(page, 1).getByLabel('Monto recibido (CLP)', { exact: true }),
  ).toHaveValue('150.000')
})

/**
 * A10 (CA4, la mitad que faltaba): Escape en la confirmación tampoco elimina el abono.
 *
 * El diálogo nativo cancela con `onCancel`, un camino distinto del botón Cancelar. Probarlo aparte
 * es lo que impide que un cambio en uno de los dos borre un abono sin querer.
 */
test('Escape en la confirmación no elimina el abono', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await page.getByLabel('Fecha', { exact: true }).fill(trip.date)
  await page.getByLabel('Destino', { exact: true }).fill(trip.destination)
  await fillAdvance(page, 1, advance)
  await page.getByRole('button', { name: 'Agregar otro abono' }).click()
  await fillAdvance(page, 2, secondAdvance)

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()

  await advanceGroup(page, 2).getByRole('button', { name: 'Eliminar abono 2' }).click()

  const confirmation = page.getByRole('dialog')
  await expect(confirmation).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(confirmation).toBeHidden()

  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(2)
  await expect(
    advanceGroup(page, 2).getByLabel('Monto recibido (CLP)', { exact: true }),
  ).toHaveValue('40.000')

  // Y sigue guardado: se guarda, se reabre y están los dos.
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(2)
})

/**
 * A11 (CA3 completo): corregir **fecha, concepto y monto** del abono, y no solo el monto.
 *
 * A4 cambiaba un dato de los tres, así que una corrección que perdiera la fecha o el concepto
 * pasaba igual. Acá se cambian los tres, se cambia uno solo de los dos abonos, y además se afirma
 * que los datos del flete siguen como estaban: guardar desde el editor no puede llevarse el viaje.
 */
test('corregir fecha, concepto y monto de un abono deja el flete como estaba', async ({ page }) => {
  /** Los tres datos corregidos del segundo abono. */
  const corrected: AdvanceFields = { date: '2026-05-20', concept: 'Peaje y pensión', amount: '99000' }

  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await page.getByLabel('Fecha', { exact: true }).fill(trip.date)
  await page.getByLabel('Destino', { exact: true }).fill(trip.destination)
  await fillAdvance(page, 1, advance)
  await page.getByRole('button', { name: 'Agregar otro abono' }).click()
  await fillAdvance(page, 2, secondAdvance)

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()

  await advanceGroup(page, 2).getByLabel('Fecha del abono', { exact: true }).fill(corrected.date)
  await advanceGroup(page, 2).getByLabel('Concepto del abono', { exact: true }).fill(corrected.concept)
  await advanceGroup(page, 2)
    .getByLabel('Monto recibido (CLP)', { exact: true })
    .fill(corrected.amount)

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await page.getByRole('link', { name: /^Abrir flete/ }).click()

  // Los tres datos corregidos del segundo abono.
  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(2)
  await expect(advanceGroup(page, 2).getByLabel('Fecha del abono', { exact: true })).toHaveValue(
    corrected.date,
  )
  await expect(
    advanceGroup(page, 2).getByLabel('Concepto del abono', { exact: true }),
  ).toHaveValue(corrected.concept)
  await expect(
    advanceGroup(page, 2).getByLabel('Monto recibido (CLP)', { exact: true }),
  ).toHaveValue('99.000')

  // El otro abono, intacto.
  await expect(advanceGroup(page, 1).getByLabel('Fecha del abono', { exact: true })).toHaveValue(
    advance.date,
  )
  await expect(
    advanceGroup(page, 1).getByLabel('Concepto del abono', { exact: true }),
  ).toHaveValue(advance.concept)
  await expect(
    advanceGroup(page, 1).getByLabel('Monto recibido (CLP)', { exact: true }),
  ).toHaveValue('150.000')

  // Y los datos del flete, como estaban.
  await expect(page.getByLabel('Fecha', { exact: true })).toHaveValue(trip.date)
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue(trip.destination)
})

/**
 * A12 (CA1, la otra puerta): anotar un abono en un flete **ya guardado** y conservarlo al reabrirlo.
 *
 * A1 y A2 anotan abonos en un flete nuevo; CA1 habla del «flete abierto en el editor», que es el
 * otro camino: el que llega después, cuando el viaje ya empezó y aparece un depósito más.
 */
test('anotar un abono en un flete ya guardado lo conserva al volver a abrirlo', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await page.getByLabel('Fecha', { exact: true }).fill(trip.date)
  await page.getByLabel('Destino', { exact: true }).fill(trip.destination)
  await fillAdvance(page, 1, advance)

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()

  // El abono que llega después, con el viaje ya guardado.
  await page.getByRole('button', { name: 'Agregar otro abono' }).click()
  await fillAdvance(page, 2, secondAdvance)

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await page.getByRole('link', { name: /^Abrir flete/ }).click()

  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(2)
  await expect(
    advanceGroup(page, 1).getByLabel('Monto recibido (CLP)', { exact: true }),
  ).toHaveValue('150.000')
  await expect(
    advanceGroup(page, 2).getByLabel('Monto recibido (CLP)', { exact: true }),
  ).toHaveValue('40.000')
})

/**
 * A13 (detalle de la revisión independiente): el formulario funciona en un origen no seguro, donde
 * `crypto.randomUUID` no existe.
 *
 * `randomUUID` solo está en contextos seguros —https o localhost—. Abierta desde el teléfono por
 * `http://192.168…`, que es como se prueba una app en la red de la casa, la pantalla del flete
 * nuevo se caía **al abrir**: la fila del abono se crea con su identidad antes de que el chofer
 * escriba nada, y la identidad del flete también se pide ahí.
 *
 * La prueba borra `randomUUID` antes de cargar la aplicación y recorre el camino completo: abrir el
 * formulario, anotar el flete con un abono, guardarlo y volver a abrirlo. Es la única prueba que
 * simula el navegador en vez de usarlo como viene.
 */
test('anotar y guardar un flete en un origen sin crypto.randomUUID', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined, configurable: true })
  })

  await page.goto('/')
  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()

  // El formulario abre: sin identidad disponible, la fila del abono igual se puede dibujar.
  await expect(page).toHaveURL('/fletes/nuevo')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nuevo flete')

  await page.getByLabel('Fecha', { exact: true }).fill(trip.date)
  await page.getByLabel('Destino', { exact: true }).fill(trip.destination)
  await fillAdvance(page, 1, advance)

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  // Guardado y reabierto: el flete y su abono están, con identidades que el navegador aceptó.
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await expect(advanceGroup(page, 1).getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue(
    '150.000',
  )
})
