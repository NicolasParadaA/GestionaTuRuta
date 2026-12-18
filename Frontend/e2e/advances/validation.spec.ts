import { expect, test, type Page } from '../fixtures'
import {
  advanceGroup,
  fillAdvance,
  mainRows,
  minimalLegacyTrip,
  openTripEditor,
  saveTripAndReturnToList,
  seedLegacyTrip,
  seedLegacyTrips,
  type AdvanceFields,
} from '../support'

test.use({ viewport: { width: 390, height: 844 } })

/**
 * Abonos del flete — bordes y casos legados/transitorios (A7–A10, A13).
 *
 * Historia 1: el alta de un flete y «Mis fletes» ya viven en la API (solo el núcleo), mientras que
 * el editor de abonos sigue leyendo y escribiendo `localStorage` hasta las historias 5–9. Por eso
 * estas pruebas siembran un flete guardado en el almacén local y abren su editor por la dirección
 * `/fletes/:id/editar`: «Mis fletes» ya no lista los fletes guardados en el navegador.
 *
 * El almacén local solo se **escribe** para sembrar el flete heredado que el editor todavía espera;
 * las afirmaciones se hacen sobre lo que muestra la pantalla.
 *
 * Las pruebas que siguen salieron de una revisión independiente del bloque de abonos, que encontró
 * tres huecos en las siete primeras. No cambian el código: fijan conductas que ya funcionaban y
 * que nadie habría notado si se rompían.
 *
 * A8 y A9 siembran el almacén con formas que la interfaz de hoy no produce —un flete guardado por
 * una versión anterior, un abono roto a mano— y abren el editor por su dirección, porque «Mis
 * fletes» ya no lista los fletes guardados en el navegador. Las afirmaciones se hacen sobre lo que
 * muestra la pantalla.
 */

/** El flete de prueba: la fecha y el destino que se siembran en el editor y que A13 verifica en la lista. */
const trip = {
  date: '2026-05-14',
  destination: 'Rancagua',
} as const

/** El abono tal como lo escribe el chofer. */
const advance: AdvanceFields = {
  concept: 'Peaje y petróleo',
  amount: '150000',
}

/** El segundo abono del mismo viaje: otro depósito, para otro gasto. */
const secondAdvance: AdvanceFields = {
  concept: 'Alimentación',
  amount: '40000',
}

/** La identidad del flete sembrado en el almacén local que abre el editor. */
const localTripId = 'flete-local-1'

/** El primer abono. */
const firstAdvance = (page: Page) => advanceGroup(page, 1)

/** Abre el editor de un flete sembrado en el almacén local. */
const openSeededEditor = (page: Page): Promise<void> => openTripEditor(page, localTripId)

/** Siembra un flete local sin registros y abre su editor: el camino de estas pruebas. */
async function openLocalTrip(page: Page): Promise<void> {
  await seedLegacyTrip(page, minimalLegacyTrip(trip))
  await openSeededEditor(page)
}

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
  await openLocalTrip(page)

  // Fecha y concepto, sin tocar el monto.
  await page.getByRole('button', { name: '+ Abono', exact: true }).click()
  const abono = firstAdvance(page)
  await abono.getByLabel('Concepto del abono', { exact: true }).fill(advance.concept)
  await expect(abono.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('')

  await saveTripAndReturnToList(page)

  await openSeededEditor(page)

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

  await seedLegacyTrips(page, [legacy])
  await openTripEditor(page, legacy.id)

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
  await saveTripAndReturnToList(page)

  await openTripEditor(page, legacy.id)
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
  await seedLegacyTrips(page, [
    minimalLegacyTrip(
      { id: 'roto-1', date: '2026-05-02', destination: 'Santiago' },
      {
        origin: 'Quintero',
        advances: [
          { date: '2026-05-02' }, // sin identidad: no es un abono
          { id: 'bueno-1', date: '2026-05-02', concept: 'Peaje y petróleo', amount: 150000 },
          null,
          { id: 'roto-2', amount: 'no es un número' },
        ],
      },
    ),
  ])

  await openTripEditor(page, 'roto-1')

  const survived = advanceGroup(page, 1)
  await expect(survived.getByLabel('Fecha del abono', { exact: true })).toHaveValue('02-05-2026')
  await expect(survived.getByLabel('Concepto del abono', { exact: true })).toHaveValue(
    'Peaje y petróleo',
  )
  await expect(survived.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('150.000')

  // Guardar y reabrir tampoco se lleva el bueno ni convierte la basura en dato.
  await saveTripAndReturnToList(page)
  await openTripEditor(page, 'roto-1')

  await expect(page.getByRole('group', { name: /^Abono \d+$/ })).toHaveCount(1)
  await expect(
    advanceGroup(page, 1).getByLabel('Monto recibido (CLP)', { exact: true }),
  ).toHaveValue('150.000')
})

/**
 * A10 (CA4, la mitad que faltaba): Escape en la confirmación tampoco elimina el abono.
 *
 * El `ConfirmDialog` de PrimeReact cierra con Escape (`closeOnEscape`), un camino distinto del
 * botón Cancelar. Probarlo aparte es lo que impide que un cambio en uno de los dos borre un abono
 * sin querer.
 */
test('Escape en la confirmación no elimina el abono', async ({ page }) => {
  await openLocalTrip(page)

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
 * formulario, anotar el flete y un abono, guardarlo y verlo en «Mis fletes». En la Historia 1 el
 * alta guarda solo el núcleo del flete en la API, así que se afirman la fecha y el destino en la
 * lista; el abono queda a la vista en el formulario hasta que las historias 5–9 lo migren. Es la
 * única prueba que simula el navegador en vez de usarlo como viene.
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

  await saveTripAndReturnToList(page)

  // El flete quedó guardado por la API: la lista muestra su núcleo con los datos escritos.
  const trips = mainRows(page)
  await expect(trips).toHaveCount(1)
  await expect(trips.first()).toContainText('14-05-2026')
  await expect(trips.first()).toContainText(trip.destination)
})
