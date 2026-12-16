import { expect, test, type Locator, type Page } from '@playwright/test'

/** Claves del navegador donde la aplicación guarda fletes y gastos. */
const tripsKey = 'mi-cuaderno-de-ruta.fletes.v1'
const expensesKey = 'mi-cuaderno-de-ruta.gastos.v1'

/** Quince de diciembre de 2026 al mediodía local, fijo antes de navegar en todas las pruebas. */
const fixedNow = new Date(2026, 11, 15, 12, 0, 0)

/** «Diciembre» y «Diciembre 2026» para la fecha local fijada, como los helpers de `date.ts`. */
const currentMonthName = (() => {
  const month = new Intl.DateTimeFormat('es-CL', { month: 'long' }).format(fixedNow)
  return month.charAt(0).toUpperCase() + month.slice(1)
})()
const currentYear = fixedNow.getFullYear()
const currentPeriod = `${currentMonthName} ${currentYear}`

/** Una fecha del mes calendario de `fixedNow` en la forma `YYYY-MM-DD` que guarda la aplicación. */
const currentMonthDate = `${currentYear}-${String(fixedNow.getMonth() + 1).padStart(2, '0')}-15`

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

/** Instante ISO de ayer a una hora local, para que la marca de guardado sea «Ayer HH:mm». */
function yesterdayAt(hours: number, minutes: number): string {
  return new Date(
    fixedNow.getFullYear(),
    fixedNow.getMonth(),
    fixedNow.getDate() - 1,
    hours,
    minutes,
  ).toISOString()
}

/** Un monto formateado como lo muestra la aplicación (es-CL). */
const money = (amount: number): string =>
  `${amount < 0 ? '-' : ''}$${new Intl.NumberFormat('es-CL').format(Math.abs(amount))}`

type SeedFuelLoad = {
  id: string
  odometer: number | null
  liters: number | null
  amount: number | null
}

type SeedAdvance = {
  id: string
  date: string
  concept: string
  amount: number | null
}

/** Un gasto heredado dentro del flete, con la forma que dejaba la Historia 3a. */
type SeedLegacyExpense = {
  id: string
  date: string
  concept: string
  amount: number | null
}

/** Un gasto guardado en la lista propia con los campos nuevos de S8. */
type SeedExpense = {
  id: string
  tripId: string | null
  date: string
  concept: string
  amount: number | null
  category?: 'fuel' | 'toll' | 'other'
  needsReview?: boolean
}

type SeedTrip = {
  id: string
  updatedAt: string
  date: string
  guide: string
  origin: string
  destination: string
  product: string
  weight: number | null
  startOdometer: number | null
  endOdometer: number | null
  fuelLoads: readonly SeedFuelLoad[]
  departure: string
  arrival: string
  notes: string
  advances: readonly SeedAdvance[]
  expenses: readonly SeedLegacyExpense[]
}

/** Un flete completo con la forma que lee `localStorageTripRepository`, modificable por prueba. */
function seedTrip(overrides: Partial<SeedTrip> = {}): SeedTrip {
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

/** Siembra fletes y gastos antes de que la aplicación cargue en cada navegación. */
async function seedStorage(
  page: Page,
  trips: readonly SeedTrip[],
  expenses: readonly SeedExpense[] = [],
): Promise<void> {
  await page.clock.install({ time: fixedNow })
  await page.addInitScript(
    ({
      tripsKey: tripsStorageKey,
      expensesKey: expensesStorageKey,
      trips: seededTrips,
      expenses: seededExpenses,
    }: {
      tripsKey: string
      expensesKey: string
      trips: readonly unknown[]
      expenses: readonly unknown[]
    }) => {
      window.localStorage.setItem(tripsStorageKey, JSON.stringify(seededTrips))
      window.localStorage.setItem(expensesStorageKey, JSON.stringify(seededExpenses))
    },
    {
      tripsKey,
      expensesKey,
      trips,
      expenses,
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

/** El enlace de una acción de Inicio, buscado dentro del contenido principal. */
const mainLink = (page: Page, name: string) =>
  page.getByRole('main').getByRole('link', { name, exact: true })

test('el inicio móvil muestra identidad, período, acciones y estado vacío', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(page, [])
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hola, Conductor')
  await expect(page.getByRole('main').getByText('GestionaTuRuta', { exact: true })).toBeVisible()
  await expect(
    page.getByRole('main').getByText(`Camión Sin patente · ${currentPeriod}`, { exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText('¿Qué quieres hacer hoy?')

  const newTrip = mainLink(page, 'Nuevo flete')
  await expect(newTrip).toBeVisible()
  await expect(newTrip).toHaveAttribute('href', '/fletes/nuevo')
  await expect(
    page.getByRole('main').getByText('Anota los datos que tengas a mano', { exact: true }),
  ).toBeVisible()

  const tripList = mainLink(page, 'Ver mis fletes')
  await expect(tripList).toBeVisible()
  await expect(tripList).toHaveAttribute('href', '/fletes')
  await expect(
    page.getByRole('main').getByText('0 fletes registrados · 0 en borrador', { exact: true }),
  ).toBeVisible()

  const expenses = mainLink(page, 'Ver mis gastos')
  await expect(expenses).toBeVisible()
  await expect(expenses).toHaveAttribute('href', '/gastos')
  await expect(
    page
      .getByRole('main')
      .getByText(`Combustible y peajes · ${money(0)}`, { exact: true }),
  ).toBeVisible()

  // Los tres accesos táctiles miden al menos 48 px y el borrador ausente no muestra «Para retomar».
  for (const link of [newTrip, tripList, expenses]) {
    const box = await boxOf(link)
    expect(box.height).toBeGreaterThanOrEqual(48)
  }
  await expect(page.getByRole('heading', { name: 'Para retomar' })).toHaveCount(0)

  // Los datos de ejemplo del diseño nunca se muestran: la identidad y el período son dinámicos.
  await expect(page.locator('body')).not.toContainText('Rodrigo')
  await expect(page.locator('body')).not.toContainText('PPU-KL84')
})

test('el inicio móvil cuenta fletes, borradores y gasto mensual y retoma el último borrador', async ({
  page,
}) => {
  const latestDraft = seedTrip({
    id: 'borrador-reciente',
    updatedAt: todayAt(14, 20),
    date: currentMonthDate,
    origin: 'Maipú',
    destination: '',
    product: 'ca-24 Asfalto',
  })
  const olderDraft = seedTrip({
    id: 'borrador-viejo',
    updatedAt: yesterdayAt(10, 0),
    date: currentMonthDate,
    origin: 'Otra',
    destination: '',
    product: 'Otro Producto',
    fuelLoads: [{ id: 'carga-1', odometer: 1000, liters: 100, amount: 100000 }],
  })
  const completedTrip = seedTrip({
    id: 'completado',
    updatedAt: yesterdayAt(9, 0),
    date: currentMonthDate,
    origin: 'San Bernardo',
    destination: 'Rancagua',
    product: 'ca-24 Asfalto',
    arrival: '10:00',
  })
  const inRouteTrip = seedTrip({
    id: 'en-ruta',
    updatedAt: yesterdayAt(8, 0),
    date: currentMonthDate,
    origin: 'Maipú',
    destination: 'Valparaíso',
    product: 'ca-24 Asfalto',
  })
  const expenses: readonly SeedExpense[] = [
    {
      id: 'gasto-peaje',
      tripId: null,
      date: currentMonthDate,
      concept: 'Peaje',
      amount: 4000,
      category: 'toll',
      needsReview: false,
    },
    {
      id: 'gasto-estacionamiento',
      tripId: null,
      date: currentMonthDate,
      concept: 'Estacionamiento',
      amount: 12000,
      category: 'other',
      needsReview: false,
    },
  ]

  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(page, [latestDraft, olderDraft, completedTrip, inRouteTrip], expenses)
  await page.goto('/')

  // 100.000 de la carga de combustible de `olderDraft` + 4.000 del peaje + 12.000 del estacionamiento.
  const expectedTotalSpent =
    olderDraft.fuelLoads.reduce((total, load) => total + (load.amount ?? 0), 0) +
    expenses.reduce((total, expense) => total + (expense.amount ?? 0), 0)
  const totalSpent = money(expectedTotalSpent)
  await expect(
    page
      .getByRole('main')
      .getByText('4 fletes registrados · 2 en borrador', { exact: true }),
  ).toBeVisible()
  await expect(
    page
      .getByRole('main')
      .getByText(`Combustible y peajes · ${totalSpent}`, { exact: true }),
  ).toBeVisible()

  await expect(page.getByRole('heading', { name: 'Para retomar' })).toBeVisible()
  await expect(
    page.getByRole('main').getByText('Borrador sin cerrar', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText('Maipú → Por completar', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText('ca-24 Asfalto · Hoy 14:20', { exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText('Otro Producto')

  const continueLink = mainLink(page, 'Continuar')
  await expect(continueLink).toHaveAttribute('href', '/fletes/borrador-reciente/editar')
  const continueBox = await boxOf(continueLink)
  expect(continueBox.height).toBeGreaterThanOrEqual(48)
})

test('el inicio de escritorio muestra identidad, navegación y el borrador en dos columnas', async ({
  page,
}) => {
  const draft = seedTrip({
    id: 'borrador-escritorio',
    updatedAt: todayAt(14, 20),
    date: currentMonthDate,
    origin: 'Maipú',
    destination: '',
    product: 'ca-24 Asfalto',
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await seedStorage(page, [draft])
  await page.goto('/')

  // Barra superior: marca, navegación con las etiquetas del diseño y meta dinámica del perfil.
  await expect(page.getByRole('link', { name: 'GestionaTuRuta' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible()
  await expect(
    page.getByRole('banner').getByText('Conductor · Sin patente', { exact: true }),
  ).toBeVisible()

  // Encabezado de página de escritorio; la cabecera móvil queda oculta.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Hola, Conductor')
  await expect(
    page.getByText(
      'Gestiona tus fletes, cargas de combustible, gastos y abonos desde un solo lugar.',
      { exact: true },
    ),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText('GestionaTuRuta', { exact: true }),
  ).toBeHidden()
  await expect(
    page.getByRole('main').getByText(`Camión Sin patente · ${currentPeriod}`, { exact: true }),
  ).toBeHidden()

  // Subtítulos de escritorio visibles y los de móvil ocultos.
  await expect(
    page.getByRole('main').getByText('1 flete · 1 en borrador', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText(`1 flete registrado · 1 en borrador`, { exact: true }),
  ).toBeHidden()
  await expect(
    page.getByRole('main').getByText(`${currentMonthName} · ${money(0)}`, { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText(`Combustible y peajes · ${money(0)}`, { exact: true }),
  ).toBeHidden()
  await expect(
    page.getByRole('main').getByText(
      'Escribe lo que tengas a mano. El resto puede esperar.',
      { exact: true },
    ),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText('Anota los datos que tengas a mano', { exact: true }),
  ).toBeHidden()

  // «Para retomar» acompaña a los accesos principales a la derecha, en una columna más angosta.
  const actions = page.getByRole('main').getByRole('region', { name: 'Gestión de fletes' })
  const recent = page.getByRole('main').getByRole('region', { name: 'Flete reciente' })
  await expect(actions).toBeVisible()
  await expect(recent).toBeVisible()
  const actionsBox = await boxOf(actions)
  const recentBox = await boxOf(recent)
  expect(recentBox.x).toBeGreaterThan(actionsBox.x)
  expect(recentBox.width).toBeLessThan(actionsBox.width)

  await expect(
    page.getByRole('main').getByText('Maipú → Por completar', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText('ca-24 Asfalto · Guardado Hoy 14:20', { exact: true }),
  ).toBeVisible()
  const continueLink = mainLink(page, 'Continuar flete')
  await expect(continueLink).toHaveAttribute('href', '/fletes/borrador-escritorio/editar')
  await expect(mainLink(page, 'Continuar')).toHaveCount(0)

  await expect(page.locator('body')).not.toContainText('Rodrigo')
  await expect(page.locator('body')).not.toContainText('PPU-KL84')
})

test('los gastos heredados migrados no se cuentan dos veces en Inicio', async ({ page }) => {
  const legacyTrip = seedTrip({
    id: 'legado-con-gastos',
    date: currentMonthDate,
    origin: 'Maipú',
    destination: 'Rancagua',
    product: 'ca-24 Asfalto',
    fuelLoads: [{ id: 'carga-1', odometer: 120100, liters: 100, amount: 100000 }],
    expenses: [
      { id: 'gasto-legado-1', date: currentMonthDate, concept: 'Peaje', amount: 4000 },
      { id: 'gasto-legado-2', date: currentMonthDate, concept: 'Estacionamiento', amount: 12000 },
    ],
  })

  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(page, [legacyTrip])
  await page.goto('/')

  // La migración pasa los gastos viejos del flete a la lista propia una sola vez: 100.000 de la
  // carga + 4.000 + 12.000 = 116.000, nunca el doble.
  await expect(
    page
      .getByRole('main')
      .getByText(`Combustible y peajes · ${money(116000)}`, { exact: true }),
  ).toBeVisible()
})
