import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * T5 — shell del formulario Nuevo/Editar flete del rediseño Penpot/Stitch (S5, S7, S9, S10).
 *
 * Cubre la cabecera fija móvil con volver, badge, subtítulo y pestañas locales; la acción fija
 * «Guardar avance» de 48 px; la cabecera, grilla de 12 columnas y ubicación de pestañas/guardar
 * en escritorio; las etiquetas y placeholders exactos de Datos del flete; el acordeón colapsado
 * «Por completar cuando puedas» y la transición «Paso 1 de 4» → «Completado»; el badge derivado
 * y las pestañas activas al editar; y el layout con registros.
 *
 * El reloj se fija en diciembre de 2026 para que cualquier fecha o estado derivado sea estable.
 */

const tripsKey = 'mi-cuaderno-de-ruta.fletes.v1'
const expensesKey = 'mi-cuaderno-de-ruta.gastos.v1'
const fixedNow = new Date(2026, 11, 15, 12, 0, 0)

type SeedTrip = ReturnType<typeof seedTrip>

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

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  expect(box, 'el elemento tiene una caja visible').not.toBeNull()
  if (box === null) throw new Error('sin caja visible')
  return box
}

const main = (page: Page) => page.getByRole('main')

test('en móvil la cabecera fija, el volver, las pestañas, el badge y Guardar avance fijo cumplen 48 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(page, [])
  await page.goto('/fletes/nuevo')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nuevo flete')
  await expect(main(page).getByText('En borrador', { exact: true })).toBeVisible()
  await expect(
    main(page).getByText('Escribe lo que tengas a mano. El resto puede esperar.', {
      exact: true,
    }),
  ).toBeVisible()

  const back = main(page).getByRole('link', { name: 'Volver a Mis fletes' })
  await expect(back).toBeVisible()
  await expect(back).toHaveAttribute('href', '/fletes')
  const backBox = await boxOf(back)
  expect(backBox.height).toBeGreaterThanOrEqual(48)
  expect(backBox.width).toBeGreaterThanOrEqual(48)

  const tabs = main(page).getByRole('navigation', { name: 'Navegación principal' })
  await expect(tabs).toBeVisible()
  const newTab = tabs.getByRole('link', { name: 'Nuevo flete', exact: true })
  const listTab = tabs.getByRole('link', { name: 'Ver mis fletes', exact: true })
  await expect(newTab).toHaveAttribute('aria-current', 'page')
  await expect(newTab).toHaveClass(/bg-blue-600/)
  expect(await listTab.getAttribute('aria-current')).toBeNull()
  for (const tab of [newTab, listTab]) {
    const box = await boxOf(tab)
    expect(box.height).toBeGreaterThanOrEqual(48)
  }

  const save = main(page).getByRole('button', { name: 'Guardar avance' })
  await expect(save).toBeVisible()
  await expect(save).toHaveAttribute('type', 'submit')
  const saveBox = await boxOf(save)
  expect(saveBox.height).toBeGreaterThanOrEqual(48)
  expect(saveBox.y + saveBox.height).toBeGreaterThan(844 - 40)

  // La cabecera es fija: al bajar, sigue pegada arriba.
  const header = main(page).locator('header').first()
  const headerBox = await boxOf(header)
  expect(headerBox.y).toBeCloseTo(0, 0)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  const scrolledHeader = await boxOf(header)
  expect(scrolledHeader.y).toBeCloseTo(0, 0)
  const scrolledSave = await boxOf(save)
  expect(scrolledSave.y + scrolledSave.height).toBeGreaterThan(844 - 40)
})

test('en escritorio el estado vacío muestra Datos a la izquierda, el acordeón y Guardar avance bajo la columna derecha', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedStorage(page, [])
  await page.goto('/fletes/nuevo')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nuevo flete')
  await expect(main(page).getByText('En borrador', { exact: true })).toBeVisible()
  await expect(
    main(page).getByText('Escribe lo que tengas a mano. El resto puede esperar.', {
      exact: true,
    }),
  ).toBeVisible()

  const dataHeading = main(page).getByRole('heading', { level: 2, name: 'Datos del flete' })
  const sideHeading = main(page).getByRole('heading', {
    level: 2,
    name: 'Por completar cuando puedas',
  })
  await expect(dataHeading).toBeVisible()
  await expect(sideHeading).toBeVisible()
  const dataBox = await boxOf(dataHeading)
  const sideBox = await boxOf(sideHeading)
  expect(sideBox.x).toBeGreaterThan(dataBox.x)

  await expect(main(page).getByText('Paso 1 de 4', { exact: true })).toBeVisible()

  const newTab = main(page).getByRole('link', { name: 'Nuevo flete', exact: true })
  const listTab = main(page).getByRole('link', { name: 'Ver mis fletes', exact: true })
  await expect(newTab).toHaveAttribute('aria-current', 'page')
  expect(await listTab.getAttribute('aria-current')).toBeNull()

  const save = main(page).getByRole('button', { name: 'Guardar avance' })
  await expect(save).toBeVisible()
  const saveBox = await boxOf(save)
  const collapsed = main(page).getByRole('button', { name: '+ Carga', exact: true })
  const collapsedBox = await boxOf(collapsed)
  expect(saveBox.y).toBeGreaterThan(collapsedBox.y)
  expect(saveBox.x).toBeGreaterThan(dataBox.x)
})

test('el acordeón «Por completar cuando puedas» muestra los textos exactos y al expandir no duplica filas vacías', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(page, [])
  await page.goto('/fletes/nuevo')

  const rows = [
    { title: 'Combustible y odómetro', subtitle: 'Sin cargas anotadas', action: '+ Carga' },
    { title: 'Gastos del flete', subtitle: 'Peajes, pensión, otros', action: '+ Gasto' },
    { title: 'Abonos', subtitle: 'Plata recibida de la empresa', action: '+ Abono' },
  ] as const

  for (const row of rows) {
    await expect(main(page).getByText(row.title, { exact: true })).toBeVisible()
    await expect(main(page).getByText(row.subtitle, { exact: true })).toBeVisible()
    const button = main(page).getByRole('button', { name: row.action, exact: true })
    await expect(button).toBeVisible()
    await expect(button).toHaveAttribute('type', 'button')
    const box = await boxOf(button)
    expect(box.height).toBeGreaterThanOrEqual(48)
  }

  // Expandir Combustible no crea una segunda fila vacía y deja las otras dos acciones disponibles.
  await main(page).getByRole('button', { name: '+ Carga', exact: true }).click()
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Combustible y odómetro' }),
  ).toBeVisible()
  await expect(main(page).getByRole('group', { name: 'Carga 1', exact: true })).toHaveCount(1)
  await expect(main(page).getByRole('button', { name: '+ Gasto', exact: true })).toBeVisible()
  await expect(main(page).getByRole('button', { name: '+ Abono', exact: true })).toBeVisible()

  // Expandir Gastos mantiene Abonos disponible y tampoco duplica filas.
  await main(page).getByRole('button', { name: '+ Gasto', exact: true }).click()
  await expect(
    main(page).getByRole('heading', { level: 2, name: 'Gastos del flete' }),
  ).toBeVisible()
  await expect(main(page).getByRole('group', { name: 'Gasto 1', exact: true })).toHaveCount(1)
  await expect(main(page).getByRole('button', { name: '+ Abono', exact: true })).toBeVisible()

  // Expandir Abonos deja las tres secciones abiertas, todavía en «Paso 1 de 4».
  await main(page).getByRole('button', { name: '+ Abono', exact: true }).click()
  await expect(main(page).getByRole('group', { name: 'Abono 1', exact: true })).toHaveCount(1)
  await expect(main(page).getByRole('button', { name: '+ Carga', exact: true })).toHaveCount(0)
  await expect(main(page).getByText('Paso 1 de 4', { exact: true })).toBeVisible()
})

test('al escribir contenido en las tres secciones pasa de «Paso 1 de 4» a «Completado» y muestra Registros del flete', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(page, [])
  await page.goto('/fletes/nuevo')

  await main(page).getByRole('button', { name: '+ Carga', exact: true }).click()
  await main(page)
    .getByRole('group', { name: 'Carga 1', exact: true })
    .getByLabel('Litros', { exact: true })
    .fill('80')

  await expect(main(page).getByRole('heading', { name: 'Registros del flete' })).toBeVisible()
  await expect(main(page).getByText('Paso 1 de 4', { exact: true })).toBeVisible()

  // Con solo una sección con contenido, las otras dos siguen accesibles como tarjetas expandidas.
  const gasto = main(page).getByRole('group', { name: 'Gasto 1', exact: true })
  await gasto.getByLabel('Concepto del gasto', { exact: true }).fill('Peaje')
  await expect(main(page).getByText('Paso 1 de 4', { exact: true })).toBeVisible()

  const abono = main(page).getByRole('group', { name: 'Abono 1', exact: true })
  await abono.getByLabel('Concepto del abono', { exact: true }).fill('Abono')
  await expect(main(page).getByText('Completado', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Paso 1 de 4', { exact: true })).toHaveCount(0)

  for (const heading of ['Combustible y odómetro', 'Gastos del flete', 'Abonos']) {
    await expect(main(page).getByRole('heading', { level: 2, name: heading })).toBeVisible()
  }
})

test('Datos del flete muestra las etiquetas y placeholders exactos y conserva el guardado', async ({
  page,
}) => {
  await seedStorage(page, [])
  await page.goto('/fletes/nuevo')

  const expectedPlaceholders = [
    ['N.º de guía', 'Por completar'],
    ['Origen', 'Ej.: Maipú'],
    ['Destino', 'Por completar'],
    ['Producto', 'ca-24 Asfalto'],
    ['Kilos (kg)', 'Por completar'],
    ['Observaciones', 'Descarga, regreso, próxima carga...'],
  ] as const

  for (const [label, placeholder] of expectedPlaceholders) {
    await expect(page.getByLabel(label, { exact: true })).toHaveAttribute('placeholder', placeholder)
  }

  for (const label of ['Fecha', 'Hora de salida', 'Hora de llegada']) {
    await expect(page.getByLabel(label, { exact: true })).toBeVisible()
  }

  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-15')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByLabel('Producto', { exact: true }).fill('ca-24 Asfalto')
  await page.getByLabel('Observaciones', { exact: true }).fill('Descarga en patio')
  await main(page).getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')
  const trip = page.getByRole('listitem').first()
  await expect(trip).toContainText('Maipú → Rancagua')
  await expect(trip).toContainText('ca-24 Asfalto')
  await expect(trip).toContainText('15-12-2026')
})

test('al editar el badge se deriva del flete y «Ver mis fletes» queda activa', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(page, [
    seedTrip({
      id: 'en-ruta',
      date: '2026-12-15',
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'ca-24 Asfalto',
    }),
    seedTrip({
      id: 'completado',
      date: '2026-12-14',
      origin: 'Santiago',
      destination: 'Temuco',
      product: 'Áridos',
      arrival: '12:00',
    }),
  ])

  await page.goto('/fletes/en-ruta/editar')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await expect(main(page).getByText('En ruta', { exact: true })).toBeVisible()
  await expect(
    main(page).getByText('Escribe lo que tengas a mano. El resto puede esperar.', {
      exact: true,
    }),
  ).toBeVisible()

  const tabs = main(page).getByRole('navigation', { name: 'Navegación principal' })
  const newTab = tabs.getByRole('link', { name: 'Nuevo flete', exact: true })
  const listTab = tabs.getByRole('link', { name: 'Ver mis fletes', exact: true })
  await expect(listTab).toHaveAttribute('aria-current', 'page')
  await expect(listTab).toHaveClass(/bg-blue-600/)
  expect(await newTab.getAttribute('aria-current')).toBeNull()

  await page.goto('/fletes/completado/editar')
  await expect(main(page).getByText('Completado', { exact: true })).toBeVisible()
})

test('en escritorio con registros Guardar avance va arriba a la derecha y Combustible queda sobre Gastos y Abonos', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(
    page,
    [
      seedTrip({
        id: 'con-registros',
        date: '2026-12-15',
        origin: 'Maipú',
        destination: 'Rancagua',
        product: 'ca-24 Asfalto',
        arrival: '12:00',
        fuelLoads: [{ id: 'carga-1', odometer: 120100, liters: 80, amount: 95000 }],
        advances: [{ id: 'abono-1', date: '2026-12-15', concept: 'Abono', amount: 150000 }],
      }),
    ],
    [
      {
        id: 'gasto-1',
        tripId: 'con-registros',
        date: '2026-12-15',
        concept: 'Peaje',
        amount: 18400,
        category: 'toll',
        needsReview: false,
      },
    ],
  )

  await page.goto('/fletes/con-registros/editar')
  await expect(main(page).getByRole('heading', { name: 'Registros del flete' })).toBeVisible()
  for (const heading of ['Combustible y odómetro', 'Gastos del flete', 'Abonos']) {
    await expect(main(page).getByRole('heading', { level: 2, name: heading })).toBeVisible()
  }
  await expect(main(page).getByText('Completado', { exact: true })).toHaveCount(2)

  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(main(page).getByRole('heading', { name: 'Registros del flete' })).toBeHidden()

  const save = main(page).getByRole('button', { name: 'Guardar avance' })
  const dataHeading = main(page).getByRole('heading', { level: 2, name: 'Datos del flete' })
  const fuelHeading = main(page).getByRole('heading', {
    level: 2,
    name: 'Combustible y odómetro',
  })
  const expensesHeading = main(page).getByRole('heading', { level: 2, name: 'Gastos del flete' })
  const advancesHeading = main(page).getByRole('heading', { level: 2, name: 'Abonos' })

  const saveBox = await boxOf(save)
  const dataBox = await boxOf(dataHeading)
  const fuelBox = await boxOf(fuelHeading)
  const expensesBox = await boxOf(expensesHeading)
  const advancesBox = await boxOf(advancesHeading)

  expect(saveBox.y).toBeLessThan(dataBox.y)
  expect(saveBox.x).toBeGreaterThan(dataBox.x)
  expect(fuelBox.x).toBeGreaterThan(dataBox.x)
  expect(expensesBox.x).toBeGreaterThan(dataBox.x)
  expect(advancesBox.x).toBeGreaterThan(expensesBox.x)
  expect(Math.abs(advancesBox.y - expensesBox.y)).toBeLessThan(4)
  expect(fuelBox.y).toBeLessThan(expensesBox.y)
})

test('al pasar a registros se conservan los odómetros escritos y el foco de la fila activa', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(page, [])
  await page.goto('/fletes/nuevo')

  await main(page).getByRole('button', { name: '+ Carga' }).click()

  const startOdometer = page.getByLabel('Odómetro inicial (km)', { exact: true })
  const endOdometer = page.getByLabel('Odómetro final (km)', { exact: true })
  await startOdometer.fill('120000')
  await endOdometer.fill('120500')

  const loadOdometer = page.getByLabel('Odómetro de la carga (km)', { exact: true })
  await loadOdometer.click()
  await page.keyboard.type('120100', { delay: 20 })

  await expect(loadOdometer).toBeFocused()
  await expect(loadOdometer).toHaveValue('120100')
  await expect(startOdometer).toHaveValue('120000')
  await expect(endOdometer).toHaveValue('120500')

  await main(page).getByRole('button', { name: 'Guardar avance' }).first().click()
  await expect(page).toHaveURL('/fletes')

  const stored = await page.evaluate((key) => {
    const trips = JSON.parse(window.localStorage.getItem(key) ?? '[]') as Array<{
      startOdometer: number | null
      endOdometer: number | null
      fuelLoads: Array<{ odometer: number | null }>
    }>
    return trips[0]
  }, tripsKey)
  expect(stored).toBeDefined()
  if (stored === undefined) throw new Error('sin flete guardado')
  expect(stored.startOdometer).toBe(120000)
  expect(stored.endOdometer).toBe(120500)
  expect(stored.fuelLoads[0]?.odometer).toBe(120100)
})
