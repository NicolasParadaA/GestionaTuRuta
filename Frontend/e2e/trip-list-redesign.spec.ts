import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * T3 — «Mis fletes» del rediseño Penpot/Stitch.
 *
 * Cubre el estado derivado del contenido, los cuatro chips y sus estados vacíos, el borrador con
 * su aviso/tiempo guardado/«Seguir editando», las métricas Diésel/Gastos/Abonos con km y saldo
 * secundario, el subtítulo dinámico de escritorio y la cabecera móvil con volver, pestañas y
 * acción fija «Nuevo flete» de 48 px.
 */

const tripsKey = 'mi-cuaderno-de-ruta.fletes.v1'
const expensesKey = 'mi-cuaderno-de-ruta.gastos.v1'

/** Quince de diciembre de 2026 al mediodía local, fijo antes de navegar en todas las pruebas. */
const fixedNow = new Date(2026, 11, 15, 12, 0, 0)

const currentMonthLower = new Intl.DateTimeFormat('es-CL', { month: 'long' }).format(fixedNow)
const currentPeriodLower = `${currentMonthLower} de ${fixedNow.getFullYear()}`
const currentMonthDate = `${fixedNow.getFullYear()}-${String(fixedNow.getMonth() + 1).padStart(2, '0')}-15`

/** Instante ISO de hoy a una hora local, para que la marca de guardado sea «Hoy HH:mm». */
function todayAt(hours: number, minutes: number): string {
  return new Date(
    fixedNow.getFullYear(),
    fixedNow.getMonth(),
    fixedNow.getDate(),
    hours,
    minutes,
  ).toISOString()
}

type SeedTrip = ReturnType<typeof seedTrip>

/** Un flete con la forma completa que lee `localStorageTripRepository`, modificable por prueba. */
function seedTrip(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'flete',
    updatedAt: '',
    date: '',
    guide: '',
    origin: '',
    destination: '',
    product: '',
    weight: null,
    startOdometer: null,
    endOdometer: null,
    fuelLoads: [],
    departure: '',
    arrival: '',
    notes: '',
    advances: [],
    expenses: [],
    ...overrides,
  }
}

/** Siembra fletes y gastos antes de que la aplicación cargue. */
async function seedStorage(
  page: Page,
  trips: readonly SeedTrip[],
  expenses: readonly Record<string, unknown>[] = [],
): Promise<void> {
  await page.clock.install({ time: fixedNow })
  await page.addInitScript(
    ({
      tripsStorageKey,
      expensesStorageKey,
      seededTrips,
      seededExpenses,
    }: {
      tripsStorageKey: string
      expensesStorageKey: string
      seededTrips: readonly unknown[]
      seededExpenses: readonly unknown[]
    }) => {
      window.localStorage.setItem(tripsStorageKey, JSON.stringify(seededTrips))
      window.localStorage.setItem(expensesStorageKey, JSON.stringify(seededExpenses))
    },
    {
      tripsStorageKey: tripsKey,
      expensesStorageKey: expensesKey,
      seededTrips: trips,
      seededExpenses: expenses,
    },
  )
}

/** La caja visible de un elemento, con el fallo explícito si no se pudo medir. */
async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  expect(box, 'el elemento tiene una caja visible').not.toBeNull()
  if (box === null) throw new Error('sin caja visible')
  return box
}

/** Las filas de «Mis fletes» dentro del contenido principal. */
const tripRows = (page: Page) => page.getByRole('main').getByRole('listitem')

/** La fila que contiene el texto indicado (recorrido, estado o dato visible). */
const rowWith = (page: Page, text: string) =>
  tripRows(page).filter({ hasText: text })

test('el estado del flete se deriva del contenido: En borrador, En ruta y Completado', async ({
  page,
}) => {
  await seedStorage(page, [
    seedTrip({
      id: 'borrador-sin-destino',
      origin: 'Maipú',
      product: 'ca-24 Asfalto',
    }),
    seedTrip({
      id: 'borrador-con-llegada',
      origin: 'Maipú',
      destination: 'Rancagua',
      arrival: '10:00',
    }),
    seedTrip({
      id: 'en-ruta',
      date: '2026-06-14',
      origin: 'Santiago',
      destination: 'Temuco',
      product: 'ca-24 Asfalto',
    }),
    seedTrip({
      id: 'completado',
      date: '2026-06-12',
      origin: 'Valparaíso',
      destination: 'Santiago',
      product: 'Áridos',
      arrival: '12:00',
    }),
  ])
  await page.goto('/fletes')

  const draftWithoutDestination = rowWith(page, 'Maipú → Destino por completar')
  await expect(draftWithoutDestination).toContainText('Fecha por completar · Guía por completar')
  await expect(
    draftWithoutDestination.getByText('En borrador', { exact: true }),
  ).toBeVisible()

  // Tener llegada no completa el flete si falta producto: sigue siendo borrador.
  const draftWithArrival = rowWith(page, 'Maipú → Rancagua')
  await expect(draftWithArrival.getByText('En borrador', { exact: true })).toBeVisible()

  const inRoute = rowWith(page, 'Santiago → Temuco')
  await expect(inRoute.getByText('En ruta', { exact: true })).toBeVisible()

  const completed = rowWith(page, 'Valparaíso → Santiago')
  await expect(completed).toContainText('12-06-2026 · Guía por completar')
  await expect(completed.getByText('Completado', { exact: true })).toBeVisible()
})

test('los cuatro chips filtran los fletes y marcan aria-pressed', async ({ page }) => {
  await seedStorage(page, [
    seedTrip({ id: 'borrador', origin: 'SoloBorrador' }),
    seedTrip({
      id: 'en-ruta',
      date: '2026-06-14',
      origin: 'SoloEnRuta',
      destination: 'Temuco',
      product: 'ca-24 Asfalto',
    }),
    seedTrip({
      id: 'completado',
      date: '2026-06-12',
      origin: 'SoloCompletado',
      destination: 'Santiago',
      product: 'Áridos',
      arrival: '12:00',
    }),
  ])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  const rows = tripRows(page)
  const filters = page.getByRole('group', { name: 'Filtrar fletes' })
  await expect(rows).toHaveCount(3)
  await expect(filters).toBeVisible()

  const labels = ['Todos', 'En borrador', 'En ruta', 'Completados'] as const
  const chips = labels.map((label) =>
    filters.getByRole('button', { name: label, exact: true }),
  )
  const [allChip, draftChip, inRouteChip, completedChip] = chips as [
    Locator,
    Locator,
    Locator,
    Locator,
  ]
  for (const [index, label] of labels.entries()) {
    const chip = chips[index]
    if (chip === undefined) throw new Error(`falta el chip ${label}`)
    await expect(chip, `chip «${label}» visible`).toBeVisible()
    const box = await boxOf(chip)
    expect(box.height, `chip «${label}» de 48 px`).toBeGreaterThanOrEqual(48)
  }

  await expect(allChip).toHaveAttribute('aria-pressed', 'true')
  await expect(allChip).toHaveClass(/bg-blue-600/)
  for (const chip of [draftChip, inRouteChip, completedChip]) {
    await expect(chip).toHaveAttribute('aria-pressed', 'false')
  }

  await draftChip.click()
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('SoloBorrador')
  await expect(draftChip).toHaveAttribute('aria-pressed', 'true')
  await expect(allChip).toHaveAttribute('aria-pressed', 'false')

  await inRouteChip.click()
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('SoloEnRuta')

  await completedChip.click()
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('SoloCompletado')

  await allChip.click()
  await expect(rows).toHaveCount(3)
  await expect(allChip).toHaveAttribute('aria-pressed', 'true')
})

test('un filtro sin coincidencias muestra un estado vacío accesible', async ({ page }) => {
  await seedStorage(page, [seedTrip({ id: 'borrador', origin: 'SoloBorrador' })])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  await expect(tripRows(page)).toHaveCount(1)
  await page
    .getByRole('group', { name: 'Filtrar fletes' })
    .getByRole('button', { name: 'Completados', exact: true })
    .click()

  await expect(tripRows(page)).toHaveCount(0)
  const empty = page.getByRole('status')
  await expect(empty).toBeVisible()
  await expect(empty).toContainText('No hay fletes que coincidan con este filtro.')
  await expect(page.getByRole('heading', { name: 'Fecha por completar' })).toHaveCount(0)
})

test('el estado vacío general de «Mis fletes» se conserva', async ({ page }) => {
  await seedStorage(page, [])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  await expect(tripRows(page)).toHaveCount(0)
  await expect(
    page
      .getByRole('main')
      .getByText('Todavía no hay fletes guardados. Anota uno nuevo y aparecerá aquí.', {
        exact: true,
      }),
  ).toBeVisible()
  await expect(page.getByText('0 registros', { exact: true })).toBeVisible()
})

test('un borrador muestra faltantes, tiempo guardado y «Seguir editando»', async ({ page }) => {
  await seedStorage(page, [
    seedTrip({
      id: 'borrador-1',
      updatedAt: todayAt(14, 20),
      origin: 'Maipú',
      product: 'ca-24 Asfalto',
    }),
  ])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  const row = rowWith(page, 'Maipú → Destino por completar')
  await expect(row).toContainText('ca-24 Asfalto')
  await expect(row.getByText('Faltan combustible y gastos', { exact: true })).toBeVisible()
  await expect(row.getByText('Guardado Hoy 14:20', { exact: true })).toBeVisible()

  const edit = row.getByRole('link', { name: 'Seguir editando', exact: true })
  await expect(edit).toBeVisible()
  await expect(edit).toHaveAttribute('href', '/fletes/borrador-1/editar')
  const choose = row.getByRole('link', { name: /^Abrir flete/ })
  await expect(choose).toHaveAttribute('href', '/fletes/borrador-1/editar')
  await expect(choose).toHaveAccessibleName('Abrir flete Maipú → Destino por completar')

  const editBox = await boxOf(edit)
  expect(editBox.height).toBeGreaterThanOrEqual(48)
})

test('el aviso del borrador distingue combustible y gasto faltantes', async ({ page }) => {
  await seedStorage(
    page,
    [
      seedTrip({
        id: 'borrador-solo-combustible',
        origin: 'ConCombustible',
        fuelLoads: [{ id: 'carga-1', odometer: 120100, liters: 80, amount: 95000 }],
      }),
      seedTrip({
        id: 'borrador-solo-gasto',
        origin: 'ConGasto',
      }),
    ],
    [
      {
        id: 'gasto-1',
        tripId: 'borrador-solo-gasto',
        date: '2026-06-14',
        concept: 'Peaje',
        amount: 4000,
        category: 'toll',
        needsReview: false,
      },
    ],
  )
  await page.goto('/fletes')

  const withFuel = rowWith(page, 'ConCombustible → Destino por completar')
  await expect(withFuel.getByText('Falta gasto', { exact: true })).toBeVisible()

  const withExpense = rowWith(page, 'ConGasto → Destino por completar')
  await expect(withExpense.getByText('Falta combustible', { exact: true })).toBeVisible()
})

test('un borrador legado sin updatedAt conserva «Seguir editando» sin inventar hora', async ({
  page,
}) => {
  await seedStorage(page, [
    seedTrip({
      id: 'borrador-legado',
      updatedAt: '',
      origin: 'Maipú',
      product: 'ca-24 Asfalto',
    }),
  ])
  await page.goto('/fletes')

  const row = rowWith(page, 'Maipú → Destino por completar')
  await expect(row.getByRole('link', { name: 'Seguir editando', exact: true })).toBeVisible()
  await expect(row.getByText(/^Guardado /)).toHaveCount(0)
})

test('un flete en curso muestra Diésel, Gastos, Abonos, km y el saldo secundario', async ({
  page,
}) => {
  const trip = seedTrip({
    id: 'en-curso',
    date: '2026-06-14',
    guide: '4821',
    origin: 'Santiago',
    destination: 'Temuco',
    product: 'ca-24 Asfalto',
    weight: 18500,
    startOdometer: 120000,
    endOdometer: 120412,
    fuelLoads: [
      { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000 },
      { id: 'carga-2', odometer: 120300, liters: 126, amount: 7600 },
    ],
    advances: [
      { id: 'abono-1', date: '2026-06-14', concept: 'Abono del jefe', amount: 350000 },
    ],
  })
  const expenses = [
    {
      id: 'gasto-1',
      tripId: 'en-curso',
      date: '2026-06-14',
      concept: 'Peaje',
      amount: 62900,
      category: 'toll',
      needsReview: false,
    },
    {
      id: 'gasto-otro-flete',
      tripId: 'otro-flete',
      date: '2026-06-14',
      concept: 'Otro',
      amount: 99999,
      category: 'other',
      needsReview: false,
    },
    {
      id: 'gasto-general',
      tripId: null,
      date: '2026-06-14',
      concept: 'General',
      amount: 88888,
      category: 'other',
      needsReview: false,
    },
  ]

  await seedStorage(page, [trip], expenses)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  const row = tripRows(page)
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('ca-24 Asfalto · 18.500 kg · 412 km')
  await expect(row.getByText('En ruta', { exact: true })).toBeVisible()

  await expect(row.getByText('Diésel', { exact: true })).toBeVisible()
  await expect(row.getByText('$102.600', { exact: true })).toBeVisible()
  await expect(row.getByText('Gastos', { exact: true })).toBeVisible()
  await expect(row.getByText('$62.900', { exact: true })).toBeVisible()
  await expect(row.getByText('Abonos', { exact: true })).toBeVisible()
  const advances = row.getByText('$350.000', { exact: true })
  await expect(advances).toBeVisible()
  await expect(advances).toHaveClass(/text-blue-700/)

  await expect(row.getByText('Saldo', { exact: true })).toBeVisible()
  await expect(row.getByText('$287.100', { exact: true })).toBeVisible()
  // El resumen de combustible sigue disponible en el área secundaria.
  await expect(row.getByLabel('Rendimiento', { exact: true })).toHaveText('2 km/L')
})

test('el encabezado de escritorio muestra el período dinámico y la acción principal', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedStorage(page, [
    seedTrip({ id: 't1', date: currentMonthDate, origin: 'Maipú' }),
    seedTrip({ id: 't2', date: currentMonthDate, origin: 'Rengo' }),
  ])
  await page.goto('/fletes')

  await expect(page.getByRole('heading', { level: 1, name: 'Mis fletes' })).toBeVisible()
  await expect(
    page.getByRole('main').getByText(`2 fletes registrados en ${currentPeriodLower}.`, {
      exact: true,
    }),
  ).toBeVisible()

  const newTrip = page.getByRole('main').getByRole('link', { name: 'Nuevo flete', exact: true })
  await expect(newTrip).toBeVisible()
  await expect(newTrip).toHaveAttribute('href', '/fletes/nuevo')
  await expect(newTrip.locator('i.pi-plus')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Volver al menú inicio' })).toBeHidden()
})

test('el subtítulo de escritorio cuenta solo los fletes del mes actual', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedStorage(page, [
    seedTrip({ id: 'del-mes', date: currentMonthDate, origin: 'Maipú' }),
    seedTrip({ id: 'de-noviembre', date: '2026-11-30', origin: 'Rengo' }),
    seedTrip({ id: 'sin-fecha', date: '', origin: 'Quintero' }),
  ])
  await page.goto('/fletes')

  // Solo el flete de diciembre cuenta para el período anunciado; el de noviembre y el sin fecha no.
  await expect(
    page.getByRole('main').getByText(`1 flete registrado en ${currentPeriodLower}.`, {
      exact: true,
    }),
  ).toBeVisible()
})

test('en móvil la cabecera fija, el volver, las pestañas y «Nuevo flete» cumplen 48 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(page, [
    seedTrip({ id: 't1', date: '2026-06-14', origin: 'Maipú' }),
    seedTrip({ id: 't2', date: '2026-06-13', origin: 'Rengo' }),
  ])
  await page.goto('/fletes')

  await expect(page.getByRole('heading', { level: 1, name: 'Mis fletes' })).toBeVisible()
  await expect(page.getByText('2 registros', { exact: true })).toBeVisible()

  const back = page.getByRole('link', { name: 'Volver al menú inicio' })
  await expect(back).toBeVisible()
  await expect(back).toHaveAttribute('href', '/')
  const backBox = await boxOf(back)
  expect(backBox.width).toBeGreaterThanOrEqual(48)
  expect(backBox.height).toBeGreaterThanOrEqual(48)

  const tabs = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(tabs).toBeVisible()
  const newTab = tabs.getByRole('link', { name: 'Nuevo flete', exact: true })
  const listTab = tabs.getByRole('link', { name: 'Ver mis fletes', exact: true })
  await expect(listTab).toHaveAttribute('aria-current', 'page')
  await expect(listTab).toHaveClass(/bg-blue-600/)
  expect(await newTab.getAttribute('aria-current')).toBeNull()
  for (const tab of [newTab, listTab]) {
    const tabBox = await boxOf(tab)
    expect(tabBox.height).toBeGreaterThanOrEqual(48)
  }

  const fixedNew = page
    .getByRole('link', { name: 'Nuevo flete', exact: true })
    .filter({ has: page.locator('i.pi-plus') })
  await expect(fixedNew).toBeVisible()
  await expect(fixedNew).toHaveAttribute('href', '/fletes/nuevo')
  const fixedBox = await boxOf(fixedNew)
  expect(fixedBox.height).toBeGreaterThanOrEqual(48)
  expect(fixedBox.width).toBeGreaterThan(300)
  expect(fixedBox.y + fixedBox.height).toBeGreaterThan(844 - 40)

  await back.click()
  await expect(page).toHaveURL('/')

  await page.goto('/fletes')
  const tabsAgain = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(tabsAgain.getByRole('link', { name: 'Ver mis fletes', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await tabsAgain.getByRole('link', { name: 'Nuevo flete', exact: true }).click()
  await expect(page).toHaveURL('/fletes/nuevo')
})
