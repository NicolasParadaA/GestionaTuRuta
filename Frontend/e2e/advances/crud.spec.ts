import { expect, test, type APIRequestContext, type Page } from '../fixtures'
import {
  advanceGroup,
  fillAdvance,
  openTripEditor,
  saveTripAndReturnToList,
  seedApiTripsWithExpenses,
  seedTrip,
  selectTripTab,
  type AdvanceFields,
} from '../support'

test.use({ viewport: { width: 390, height: 844 } })

/**
 * Abonos del flete — CRUD (A1–A6, A11, A12).
 *
 * A1 y A2 (CA1): los abonos anotados dentro del flete vuelven a verse, con sus datos, al volver a
 * abrir ese flete, y un viaje puede llevar más de uno.
 *
 * Historia 6: los abonos viajan y persisten en la API junto con el flete. Por eso estas pruebas
 * siembran el flete con sus abonos por la API y abren su editor por la dirección
 * `/fletes/:id/editar`.
 *
 * Las afirmaciones se hacen sobre lo que muestra la pantalla y, cuando se guarda el flete, sobre
 * sus abonos persistidos en la API.
 *
 * Los campos del abono llevan en su rótulo la palabra «abono» a propósito: el flete ya tiene una
 * «Fecha», y dos controles con el mismo nombre accesible dejan ambiguas las búsquedas por nombre
 * —incluidas las de las pruebas que ya existen—. El grupo «Abono 1» es el `fieldset` que reúne
 * sus datos editables (concepto y monto), así que también se puede acotar por ahí. La fecha es de
 * solo lectura y sigue la del flete.
 *
 * El monto se afirma como «150.000» y no como «150000»: la pantalla lo lee en es-CL, con el punto
 * de miles del artboard. El número guardado es el mismo.
 */

/** El flete de prueba: la fecha y el destino que se siembran en el editor y que A13 verifica en la lista. */
const trip = {
  date: '2026-05-14',
  destination: 'Rancagua',
} as const

/** El abono tal como lo escribe el chofer. */
const advance: AdvanceFields = {
  category: 'Otros',
  concept: 'Peaje y petróleo',
  amount: '150000',
}

/** El segundo abono del mismo viaje: otro depósito, para otro gasto. */
const secondAdvance: AdvanceFields = {
  category: 'Otros',
  concept: 'Alimentación',
  amount: '40000',
}

/** La identidad del flete sembrado en la API que abre el editor. */
const localTripId = 'flete-local-1'

/** El primer abono. */
const firstAdvance = (page: Page) => advanceGroup(page, 1)

/** Abre el editor de un flete sembrado en la API. */
async function openSeededEditor(page: Page): Promise<void> {
  await openTripEditor(page, localTripId)
  await selectTripTab(page, 'Abonos del flete')
}

type StoredAdvance = {
  id: string
  date: string
  concept: string
  amount: number | null
  category: string | null
}
type StoredTrip = {
  date: string
  destination: string
  notes: string
  advances: StoredAdvance[]
}

/** Lee el flete guardado en la API para comprobar que sus abonos persisten allí y en su orden. */
async function storedTrip(request: APIRequestContext, tripId: string): Promise<StoredTrip> {
  const response = await request.get(`/trips/${tripId}`)
  expect(response.status()).toBe(200)
  return (await response.json()) as StoredTrip
}

/** Siembra un flete de la API sin registros y abre su editor: el camino de estas pruebas. */
async function openLocalTrip(page: Page, request: APIRequestContext): Promise<void> {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: localTripId, date: trip.date, destination: trip.destination }),
  ])
  await openSeededEditor(page)
}

test('anotar un abono en un flete y verlo al volver a abrirlo', async ({ page, request }) => {
  await openLocalTrip(page, request)

  await selectTripTab(page, 'Abonos del flete')
  const abono = firstAdvance(page)
  await expect(abono, 'el bloque del abono').toBeVisible()

  await abono
    .getByLabel('Categoría del abono', { exact: true })
    .selectOption({ label: advance.category })
  await abono
    .getByLabel('Descripción del abono Otros', { exact: true })
    .fill(advance.concept ?? '')
  await abono.getByLabel('Monto recibido (CLP)', { exact: true }).fill(advance.amount)

  await saveTripAndReturnToList(page)

  const saved = await storedTrip(request, localTripId)
  expect(saved.advances).toEqual([
    {
      id: expect.any(String),
      date: '',
      concept: advance.concept,
      amount: 150000,
      category: 'other',
    },
  ])

  // Se vuelve a abrir el flete sembrado: «Mis fletes» solo lista los fletes de la API.
  await openSeededEditor(page)

  const reopened = firstAdvance(page)
  await expect(reopened, 'el bloque del abono al reabrir el flete').toBeVisible()
  await expect(reopened.getByLabel('Fecha del abono', { exact: true })).toHaveValue('14-05-2026')
  await expect(reopened.getByLabel('Categoría del abono', { exact: true })).toHaveValue('other')
  await expect(
    reopened.getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveValue(advance.concept ?? '')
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
test('anotar dos abonos en el mismo flete y conservar ambos', async ({ page, request }) => {
  await openLocalTrip(page, request)

  await fillAdvance(page, 1, advance)

  await page.getByRole('button', { name: 'Agregar otro abono' }).click()
  await fillAdvance(page, 2, secondAdvance)

  await saveTripAndReturnToList(page)

  const saved = await storedTrip(request, localTripId)
  expect(saved.advances).toEqual([
    {
      id: expect.any(String),
      date: '',
      concept: advance.concept,
      amount: 150000,
      category: 'other',
    },
    {
      id: expect.any(String),
      date: '',
      concept: secondAdvance.concept,
      amount: 40000,
      category: 'other',
    },
  ])

  await openSeededEditor(page)

  // Dos abonos y ninguno más: el flete no guarda la fila vacía con la que arrancó.
  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(2)

  const reopenedFirst = advanceGroup(page, 1)
  await expect(reopenedFirst.getByLabel('Fecha del abono', { exact: true })).toHaveValue('14-05-2026')
  await expect(
    reopenedFirst.getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveValue(advance.concept ?? '')
  await expect(reopenedFirst.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue(
    '150.000',
  )

  const reopenedSecond = advanceGroup(page, 2)
  await expect(reopenedSecond.getByLabel('Fecha del abono', { exact: true })).toHaveValue(
    '14-05-2026',
  )
  await expect(
    reopenedSecond.getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveValue(secondAdvance.concept ?? '')
  await expect(reopenedSecond.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue(
    '40.000',
  )
})

/**
 * A3 (CA2): después de recargar, los abonos siguen ahí con sus datos.
 *
 * A1 ya los lee de la API al reabrir el flete dentro de la misma visita. Lo que agrega esta
 * prueba es volver a abrir la aplicación: la página se recarga **dos veces**, una sobre el listado
 * y otra sobre la dirección del flete abierto. Un guardado que viviera en memoria pasaría A1 y
 * fallaría aquí; un guardado que solo conservara el primer abono también.
 */
test('recuperar los abonos y sus datos después de recargar', async ({ page, request }) => {
  await openLocalTrip(page, request)

  await fillAdvance(page, 1, advance)
  await page.getByRole('button', { name: 'Agregar otro abono' }).click()
  await fillAdvance(page, 2, secondAdvance)

  await saveTripAndReturnToList(page)

  const saved = await storedTrip(request, localTripId)
  expect(saved.advances).toEqual([
    {
      id: expect.any(String),
      date: '',
      concept: advance.concept,
      amount: 150000,
      category: 'other',
    },
    {
      id: expect.any(String),
      date: '',
      concept: secondAdvance.concept,
      amount: 40000,
      category: 'other',
    },
  ])

  // Primera recarga: sobre el listado, como volver a abrir la aplicación.
  await page.reload()

  // El editor del flete sembrado se abre por su dirección.
  await openSeededEditor(page)

  // Segunda recarga: sobre la dirección del flete abierto.
  await page.reload()
  await selectTripTab(page, 'Abonos del flete')

  await expect(page.getByRole('group', { name: /^Abono \d+$/ }), 'los abonos guardados').toHaveCount(
    2,
  )

  const first = advanceGroup(page, 1)
  await expect(first.getByLabel('Fecha del abono', { exact: true })).toHaveValue('14-05-2026')
  await expect(
    first.getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveValue(advance.concept ?? '')
  await expect(first.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('150.000')

  const second = advanceGroup(page, 2)
  await expect(second.getByLabel('Fecha del abono', { exact: true })).toHaveValue(
    '14-05-2026',
  )
  await expect(
    second.getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveValue(secondAdvance.concept ?? '')
  await expect(second.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('40.000')
})

/**
 * A4 (CA3): corregir el monto de un abono ya guardado lo actualiza y no lo duplica.
 *
 * El viaje se guarda con dos abonos para que la prueba distinga lo que tiene que pasar de lo que
 * no: se corrige **uno**, ese monto cambia, y el otro abono sigue exactamente como estaba.
 *
 * «No duplicar» se afirma sobre los abonos: no aparece un tercer abono en el flete. El viaje se
 * reabre por su propia identidad, así que corregir tampoco anota un flete nuevo.
 */
test('corregir el monto de un abono sin duplicarlo', async ({ page, request }) => {
  /** El monto corregido del segundo abono. */
  const correctedAmount = '180000'

  await openLocalTrip(page, request)

  await fillAdvance(page, 1, advance)
  await page.getByRole('button', { name: 'Agregar otro abono' }).click()
  await fillAdvance(page, 2, secondAdvance)

  await saveTripAndReturnToList(page)

  await openSeededEditor(page)

  // Se corrige un solo dato de un solo abono.
  await advanceGroup(page, 2)
    .getByLabel('Monto recibido (CLP)', { exact: true })
    .fill(correctedAmount)

  await saveTripAndReturnToList(page)

  const saved = await storedTrip(request, localTripId)
  expect(saved.advances).toEqual([
    {
      id: expect.any(String),
      date: '',
      concept: advance.concept,
      amount: 150000,
      category: 'other',
    },
    {
      id: expect.any(String),
      date: '',
      concept: secondAdvance.concept,
      amount: 180000,
      category: 'other',
    },
  ])

  // El flete sigue siendo el mismo: se reabre su editor y es el único flete guardado ahí.
  await openSeededEditor(page)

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
 * alcanza con mirar que el grupo siga a la vista: se guarda el flete, se vuelve a abrir y se afirma
 * lo mismo. Un «cancelar» que ya hubiera sacado el abono del estado pasaría la primera mirada y
 * fallaría aquí.
 */
test('cancelar la eliminación de un abono y conservarlo tal como estaba', async ({ page, request }) => {
  await openLocalTrip(page, request)

  await fillAdvance(page, 1, advance)
  await page.getByRole('button', { name: 'Agregar otro abono' }).click()
  await fillAdvance(page, 2, secondAdvance)

  await saveTripAndReturnToList(page)

  await openSeededEditor(page)

  // Eliminar pide confirmación, y la confirmación dice de qué abono se trata.
  await advanceGroup(page, 1).getByRole('button', { name: 'Eliminar abono 1' }).click()

  const confirmation = page.getByRole('dialog')
  await expect(confirmation, 'la confirmación de eliminación').toBeVisible()
  await expect(confirmation, 'la confirmación nombra el abono').toContainText('Abono 1')

  await confirmation.getByRole('button', { name: 'Cancelar' }).click()
  await expect(confirmation).toBeHidden()

  // Cancelar no borra: el abono sigue a la vista con su fecha, concepto y monto.
  const kept = advanceGroup(page, 1)
  await expect(kept.getByLabel('Fecha del abono', { exact: true })).toHaveValue('14-05-2026')
  await expect(
    kept.getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveValue(advance.concept ?? '')
  await expect(kept.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('150.000')

  // Y sigue guardado: se guarda el flete, se vuelve a abrir y está igual.
  await saveTripAndReturnToList(page)
  const saved = await storedTrip(request, localTripId)
  expect(saved.advances).toEqual([
    {
      id: expect.any(String),
      date: '',
      concept: advance.concept,
      amount: 150000,
      category: 'other',
    },
    {
      id: expect.any(String),
      date: '',
      concept: secondAdvance.concept,
      amount: 40000,
      category: 'other',
    },
  ])
  await openSeededEditor(page)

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
 * que el que sobrevive conserva sus datos, en vez de que «eliminar» vacíe el flete o se lleve
 * el abono equivocado. Después se guarda, se vuelve a abrir, se recarga y se afirma lo mismo: un
 * abono borrado que solo se hubiera sacado de la pantalla reaparecería aquí.
 */
test('eliminar un abono deja intactos los demás y no vuelve al recargar', async ({ page, request }) => {
  await openLocalTrip(page, request)

  await fillAdvance(page, 1, advance)
  await page.getByRole('button', { name: 'Agregar otro abono' }).click()
  await fillAdvance(page, 2, secondAdvance)

  await saveTripAndReturnToList(page)

  await openSeededEditor(page)

  await advanceGroup(page, 1).getByRole('button', { name: 'Eliminar abono 1' }).click()

  const confirmation = page.getByRole('dialog')
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Sí, eliminar abono' }).click()
  await expect(confirmation).toBeHidden()

  // Queda uno solo —el segundo, renumerado «Abono 1»— y con sus datos.
  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(1)

  const survivor = advanceGroup(page, 1)
  await expect(survivor.getByLabel('Fecha del abono', { exact: true })).toHaveValue(
    '14-05-2026',
  )
  await expect(
    survivor.getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveValue(secondAdvance.concept ?? '')
  await expect(survivor.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('40.000')

  // Guardado y vuelto a abrir: un folio menos, y el que queda es el mismo.
  await saveTripAndReturnToList(page)
  const saved = await storedTrip(request, localTripId)
  expect(saved.advances).toEqual([
    {
      id: expect.any(String),
      date: '',
      concept: secondAdvance.concept,
      amount: 40000,
      category: 'other',
    },
  ])
  await openSeededEditor(page)

  // Y después de recargar sigue habiendo uno: el borrado no vuelve.
  await page.reload()
  await selectTripTab(page, 'Abonos del flete')
  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(1)
  await expect(
    advanceGroup(page, 1).getByLabel('Monto recibido (CLP)', { exact: true }),
    'el abono que sobrevivió',
  ).toHaveValue('40.000')
})

/**
 * A11 (CA3 completo): corregir **concepto y monto** del abono, y no solo el monto.
 *
 * A4 cambiaba solo el monto, así que una corrección que perdiera el concepto pasaba igual. Acá se
 * cambian concepto y monto, se cambia uno solo de los dos abonos, y además se afirma que los datos
 * del flete siguen como estaban: guardar desde el editor no puede llevarse el viaje.
 */
test('corregir concepto y monto de un abono deja el flete como estaba', async ({ page, request }) => {
  /** Categoría, descripción y monto corregidos del segundo abono. */
  const corrected: AdvanceFields = {
    category: 'Otros',
    concept: 'Peaje y estacionamiento',
    amount: '99000',
  }

  await openLocalTrip(page, request)

  await fillAdvance(page, 1, advance)
  await page.getByRole('button', { name: 'Agregar otro abono' }).click()
  await fillAdvance(page, 2, secondAdvance)

  await saveTripAndReturnToList(page)
  await openSeededEditor(page)

  await advanceGroup(page, 2)
    .getByLabel('Descripción del abono Otros', { exact: true })
    .fill(corrected.concept ?? '')
  await advanceGroup(page, 2)
    .getByLabel('Monto recibido (CLP)', { exact: true })
    .fill(corrected.amount)

  await saveTripAndReturnToList(page)
  const saved = await storedTrip(request, localTripId)
  expect(saved.advances).toEqual([
    {
      id: expect.any(String),
      date: '',
      concept: advance.concept,
      amount: 150000,
      category: 'other',
    },
    {
      id: expect.any(String),
      date: '',
      concept: corrected.concept,
      amount: 99000,
      category: 'other',
    },
  ])
  expect(saved.date).toBe(trip.date)
  expect(saved.destination).toBe(trip.destination)
  await openSeededEditor(page)

  // El segundo abono conserva la fecha del viaje y muestra concepto y monto corregidos.
  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(2)
  await expect(advanceGroup(page, 2).getByLabel('Fecha del abono', { exact: true })).toHaveValue(
    '14-05-2026',
  )
  await expect(
    advanceGroup(page, 2).getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveValue(corrected.concept ?? '')
  await expect(
    advanceGroup(page, 2).getByLabel('Monto recibido (CLP)', { exact: true }),
  ).toHaveValue('99.000')

  // El otro abono, intacto.
  await expect(advanceGroup(page, 1).getByLabel('Fecha del abono', { exact: true })).toHaveValue(
    '14-05-2026',
  )
  await expect(
    advanceGroup(page, 1).getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveValue(advance.concept ?? '')
  await expect(
    advanceGroup(page, 1).getByLabel('Monto recibido (CLP)', { exact: true }),
  ).toHaveValue('150.000')

  // Y los datos del flete, como estaban.
  await selectTripTab(page, 'Datos del flete')
  await expect(page.getByLabel('Fecha', { exact: true })).toHaveValue(trip.date)
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue(trip.destination)
})

/**
 * A12 (CA1, la otra puerta): anotar un abono en un flete **ya guardado** y conservarlo al reabrirlo.
 *
 * A1 y A2 anotan abonos en un flete sembrado sin abonos; CA1 habla del «flete abierto en el
 * editor», que es el otro camino: el que llega después, cuando el viaje ya empezó y aparece un
 * depósito más. El flete sembrado ya trae su primer abono, como el viaje que ya estaba guardado.
 */
test('anotar un abono en un flete ya guardado lo conserva al volver a abrirlo', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: localTripId,
      date: trip.date,
      destination: trip.destination,
      advances: [
        {
          id: 'abono-1',
          date: trip.date,
          concept: advance.concept ?? '',
          amount: 150000,
          category: 'other',
        },
      ],
    }),
  ])
  await openSeededEditor(page)

  // El abono que llega después, con el viaje ya guardado.
  await page.getByRole('button', { name: 'Agregar otro abono' }).click()
  await fillAdvance(page, 2, secondAdvance)

  await saveTripAndReturnToList(page)
  const saved = await storedTrip(request, localTripId)
  expect(saved.advances).toEqual([
    {
      id: 'abono-1',
      date: trip.date,
      concept: advance.concept,
      amount: 150000,
      category: 'other',
    },
    {
      id: expect.any(String),
      date: '',
      concept: secondAdvance.concept,
      amount: 40000,
      category: 'other',
    },
  ])
  await openSeededEditor(page)

  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(2)
  await expect(
    advanceGroup(page, 1).getByLabel('Monto recibido (CLP)', { exact: true }),
  ).toHaveValue('150.000')
  await expect(
    advanceGroup(page, 2).getByLabel('Monto recibido (CLP)', { exact: true }),
  ).toHaveValue('40.000')
})
