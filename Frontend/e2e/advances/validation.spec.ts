import { expect, test, type APIRequestContext, type Page } from '../fixtures'
import {
  advanceGroup,
  fillAdvance,
  mainRows,
  openTripEditor,
  saveTripAndReturnToList,
  seedApiTripsWithExpenses,
  seedTrip,
  selectTripTab,
  type AdvanceFields,
} from '../support'

test.use({ viewport: { width: 390, height: 844 } })

/**
 * Abonos del flete — bordes y casos legados/transitorios (A7–A10, A13).
 *
 * Historia 6: los abonos del flete viajan y persisten en la API. Por eso estas pruebas siembran
 * el flete con sus abonos por la API y abren su editor por la dirección `/fletes/:id/editar`.
 *
 * Las afirmaciones se hacen sobre lo que muestra la pantalla y, cuando se guarda el flete, sobre
 * sus abonos persistidos en la API.
 *
 * Las pruebas que siguen salieron de una revisión independiente del bloque de abonos, que encontró
 * tres huecos en las siete primeras. No cambian el código: fijan conductas que ya funcionaban y
 * que nadie habría notado si se rompían.
 *
 * A8 siembra un flete guardado por una versión anterior sin abonos; A9 comprueba que los abonos de
 * un flete se leen y guardan por la API.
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

/**
 * A7 (decisión sobre el monto opcional): un abono se puede guardar sin monto, y al volver a
 * abrirlo el monto sigue en blanco —«por completar»—, no en cero pesos.
 *
 * La diferencia importa: `0` es un dato —un depósito de cero pesos, que suma cero al saldo y
 * parece escrito a propósito— y el vacío es «todavía no lo sé». El abono existe igual, porque
 * tiene fecha y concepto; lo que falta es la plata. Se afirma después de guardar, de reabrir y de
 * recargar: un monto que se rellenara con cero al leer de la API pasaría la primera mirada y
 * fallaría en la última.
 */
test('guardar un abono sin monto y mostrarlo por completar, no como cero', async ({ page, request }) => {
  await openLocalTrip(page, request)

  // Categoría y descripción de Otros, sin tocar el monto.
  await selectTripTab(page, 'Abonos del flete')
  const abono = firstAdvance(page)
  await abono
    .getByLabel('Categoría del abono', { exact: true })
    .selectOption({ label: advance.category })
  await abono
    .getByLabel('Descripción del abono Otros', { exact: true })
    .fill(advance.concept ?? '')
  await expect(abono.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('')

  await saveTripAndReturnToList(page)
  const saved = await storedTrip(request, localTripId)
  expect(saved.advances).toEqual([
    {
      id: expect.any(String),
      date: '',
      concept: advance.concept,
      amount: null,
      category: 'other',
    },
  ])

  await openSeededEditor(page)

  await page.reload()
  await selectTripTab(page, 'Abonos del flete')

  // El abono está, con lo que se anotó y con el monto todavía en blanco.
  const recovered = firstAdvance(page)
  await expect(
    recovered.getByLabel('Categoría del abono', { exact: true }),
  ).toHaveValue('other')
  await expect(
    recovered.getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveValue(advance.concept ?? '')

  const amount = recovered.getByLabel('Monto recibido (CLP)', { exact: true })
  await expect(amount, 'el monto sigue por completar').toHaveValue('')
  await expect(amount, 'el monto no se rellenó con cero').not.toHaveValue('0')
})

/**
 * A8 (compatibilidad, plan.md «Compatibilidad con lo ya guardado»): un flete guardado antes de esta
 * historia se abre con sus nueve datos intactos, sin abonos, y guardarlo no los pierde.
 *
 * Es la prueba del riesgo de dato guardado: la lista de abonos es una clave nueva dentro del flete,
 * y una lectura que la exigiera dejaría ilegibles los fletes que el chofer ya tenía.
 */
test('abrir un flete guardado antes de los abonos sin perder sus datos', async ({ page, request }) => {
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

  await seedApiTripsWithExpenses(page, request, [seedTrip(legacy)])
  // La API actual siempre devuelve `advances`; se quita en la respuesta para simular el payload viejo.
  await page.route(`**/trips/${legacy.id}`, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue()
      return
    }
    const response = await route.fetch()
    const payload = (await response.json()) as Record<string, unknown>
    delete payload['advances']
    await route.fulfill({ response, json: payload })
  })
  await openTripEditor(page, legacy.id)

  await expect(page.getByLabel('Fecha', { exact: true })).toHaveValue(legacy.date)
  await expect(page.getByLabel('N.º de guía', { exact: true })).toHaveValue(legacy.guide)
  await expect(page.getByLabel('Origen', { exact: true })).toHaveValue(legacy.origin)
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue(legacy.destination)
  await expect(page.getByLabel('Producto', { exact: true })).toHaveValue(legacy.product)
  await expect(page.getByLabel('Toneladas', { exact: true })).toHaveValue('28,00')
  await expect(page.getByLabel('Hora de salida', { exact: true })).toHaveValue(legacy.departure)
  await expect(page.getByLabel('Hora de llegada', { exact: true })).toHaveValue(legacy.arrival)
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue(legacy.notes)

  // Sin abonos guardados la pestaña ofrece la fila vacía de siempre.
  await selectTripTab(page, 'Abonos del flete')
  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(1)
  const emptyCategory = firstAdvance(page).getByLabel('Categoría del abono', { exact: true })
  await expect(emptyCategory).toHaveValue('')
  await expect(emptyCategory.locator('option:checked')).toHaveText('Selecciona una categoría')
  await expect(emptyCategory.locator('option').first()).toBeDisabled()
  await expect(
    firstAdvance(page).getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveCount(0)

  // Guardar el flete viejo no le borra nada ni le inventa un abono.
  await saveTripAndReturnToList(page)

  await openTripEditor(page, legacy.id)
  await expect(page.getByLabel('Observaciones', { exact: true })).toHaveValue(legacy.notes)
  await selectTripTab(page, 'Abonos del flete')
  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(1)

  const stored = await storedTrip(request, legacy.id)
  expect(stored.notes).toBe(legacy.notes)
  expect(stored.date).toBe(legacy.date)
  expect(stored.advances).toEqual([])
})

/**
 * A9: los abonos de un flete se leen y guardan por la API y se conservan al guardar y reabrir.
 */
test('mostrar y conservar los abonos de la API en un flete', async ({ page, request }) => {
  const tripId = 'flete-con-abono-api'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: trip.date,
      destination: trip.destination,
      advances: [
        {
          id: 'abono-api',
          date: trip.date,
          concept: 'Abono de la API',
          amount: 50000,
          category: 'other',
        },
      ],
    }),
  ])

  await openTripEditor(page, tripId)
  await selectTripTab(page, 'Abonos del flete')

  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(1)
  const shown = firstAdvance(page)
  await expect(shown.getByLabel('Categoría del abono', { exact: true })).toHaveValue('other')
  await expect(
    shown.getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveValue('Abono de la API')
  await expect(shown.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('50.000')

  // Guardar conserva el abono de la API y reabrir lo sigue mostrando.
  await saveTripAndReturnToList(page)
  const saved = await storedTrip(request, tripId)
  expect(saved.advances).toEqual([
    {
      id: 'abono-api',
      date: trip.date,
      concept: 'Abono de la API',
      amount: 50000,
      category: 'other',
    },
  ])

  await openTripEditor(page, tripId)
  await selectTripTab(page, 'Abonos del flete')
  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(1)
  await expect(
    firstAdvance(page).getByLabel('Monto recibido (CLP)', { exact: true }),
  ).toHaveValue('50.000')
})

/**
 * A10 (CA4, la mitad que faltaba): Escape en la confirmación tampoco elimina el abono.
 *
 * El `ConfirmDialog` de PrimeReact cierra con Escape (`closeOnEscape`), un camino distinto del
 * botón Cancelar. Probarlo aparte es lo que impide que un cambio en uno de los dos borre un abono
 * sin querer.
 */
test('Escape en la confirmación no elimina el abono', async ({ page, request }) => {
  await openLocalTrip(page, request)

  await fillAdvance(page, 1, advance)
  await page.getByRole('button', { name: 'Agregar otro abono' }).click()
  await fillAdvance(page, 2, secondAdvance)

  await saveTripAndReturnToList(page)
  await openSeededEditor(page)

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
 * La prueba borra `randomUUID` antes de cargar la aplicación y recorre el alta completa: abrir el
 * formulario, anotar el flete y un abono, guardarlo, verlo en «Mis fletes» y comprobar que el
 * abono quedó persistido en la API. Es la única prueba que simula el navegador en vez de usarlo
 * como viene.
 */
test('anotar y guardar un flete en un origen sin crypto.randomUUID', async ({ page, request }) => {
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

  await saveTripAndReturnToList(page)

  // El flete quedó guardado por la API: la lista muestra su núcleo con los datos escritos.
  const trips = mainRows(page)
  await expect(trips).toHaveCount(1)
  await expect(trips.first()).toContainText('14-05-2026')
  await expect(trips.first()).toContainText(trip.destination)

  // Y el abono anotado en el mismo origen también persiste en la API.
  const listed = await request.get('/trips')
  expect(listed.status()).toBe(200)
  const stored = (await listed.json()) as readonly StoredTrip[]
  expect(stored).toHaveLength(1)
  expect(stored[0]?.date).toBe(trip.date)
  expect(stored[0]?.destination).toBe(trip.destination)
  expect(stored[0]?.advances).toEqual([
    {
      id: expect.any(String),
      date: '',
      concept: advance.concept,
      amount: 150000,
      category: 'other',
    },
  ])
})

test('un abono nuevo parte con Selecciona una categoría deshabilitada y Otros exige descripción', async ({
  page,
  request,
}) => {
  await openLocalTrip(page, request)
  await selectTripTab(page, 'Abonos del flete')

  const abono = firstAdvance(page)
  const category = abono.getByLabel('Categoría del abono', { exact: true })
  await expect(category.locator('option')).toHaveText([
    'Selecciona una categoría',
    'Peajes',
    'Repuestos',
    'Alimentación',
    'Pasajes',
    'Combustible (efectivo)',
    'Otros',
  ])
  await expect(category).toHaveValue('')
  await expect(category.locator('option:checked')).toHaveText('Selecciona una categoría')
  await expect(category.locator('option').first()).toBeDisabled()
  await expect(
    abono.getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveCount(0)

  await abono.getByLabel('Monto recibido (CLP)', { exact: true }).fill('150000')
  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL(`/fletes/${localTripId}/editar`)
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'Selecciona una categoría para el abono' })
      .first(),
  ).toBeVisible()
  await expect(category).toHaveAttribute('aria-invalid', 'true')
  await expect(category).toBeFocused()
  expect((await storedTrip(request, localTripId)).advances).toEqual([])

  await category.selectOption({ label: 'Peajes' })
  await expect(
    abono.getByLabel('Descripción del abono Otros', { exact: true }),
  ).toHaveCount(0)
  await category.selectOption({ label: 'Otros' })
  const description = abono.getByLabel('Descripción del abono Otros', { exact: true })
  await expect(description).toBeVisible()
  await expect(description).toHaveAttribute('required', '')
  await expect(description).toHaveAttribute('maxlength', '120')
  await expect(abono.getByText('De 1 a 120 caracteres.', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL(`/fletes/${localTripId}/editar`)
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'Completa la descripción del abono Otros' })
      .first(),
  ).toBeVisible()
  await expect(description).toHaveAttribute('aria-invalid', 'true')
  await expect(description).toBeFocused()
  expect((await storedTrip(request, localTripId)).advances).toEqual([])

  await description.fill('  Peaje especial  ')
  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL('/fletes')
  expect((await storedTrip(request, localTripId)).advances).toEqual([
    {
      id: expect.any(String),
      date: '',
      concept: 'Peaje especial',
      amount: 150000,
      category: 'other',
    },
  ])
})

test('un abono de Combustible (efectivo) se guarda como fuel sin pedir descripción', async ({
  page,
  request,
}) => {
  await openLocalTrip(page, request)
  await selectTripTab(page, 'Abonos del flete')

  const abono = firstAdvance(page)
  const category = abono.getByLabel('Categoría del abono', { exact: true })
  await category.selectOption({ label: 'Combustible (efectivo)' })
  await expect(abono.getByLabel('Descripción del abono Otros', { exact: true })).toHaveCount(0)

  await abono.getByLabel('Monto recibido (CLP)', { exact: true }).fill('45000')
  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL('/fletes')
  expect((await storedTrip(request, localTripId)).advances).toEqual([
    {
      id: expect.any(String),
      date: '',
      concept: '',
      amount: 45000,
      category: 'fuel',
    },
  ])

  await openSeededEditor(page)
  const reopened = firstAdvance(page).getByLabel('Categoría del abono', { exact: true })
  await expect(reopened).toHaveValue('fuel')
  await expect(reopened.locator('option:checked')).toHaveText('Combustible (efectivo)')
})
