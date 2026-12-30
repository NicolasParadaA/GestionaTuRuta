import { expect, test, type APIRequestContext, type Page } from '../fixtures'
import { trashTripViaApi } from '../apiTrips'
import {
  fuelLoadGroup,
  seedApiTripsWithExpenses,
  seedTrip,
  selectTripTab,
} from '../support'

/**
 * S1/S2/S5/S7/S9/S11 — pantalla «Créditos».
 *
 * Cubre el acceso móvil desde Inicio, el total general con desglose Pendiente/Pagado, el orden
 * por fecha de carga y la exclusión de efectivo y papelera, la inclusión de fletes terminados,
 * filtros de estado, búsqueda por guía/flete y paginación de a 4, la confirmación de pago con
 * fecha/hora reversible incluso en fletes terminados, y la regularización de una carga histórica
 * sin fecha/guía que se muestra como «Falta completar».
 */

const creditsScreen = (page: Page) =>
  page.getByRole('region', { name: 'Créditos', exact: true })

const creditsSummary = (page: Page) =>
  page.getByRole('region', { name: 'Resumen de créditos' })

const creditArticles = (page: Page) => creditsScreen(page).getByRole('article')

const creditArticle = (page: Page, text: string) =>
  creditArticles(page).filter({ hasText: text })

const summaryRow = (page: Page, label: string) =>
  creditsSummary(page).locator('dl > div').filter({ hasText: label })

const storedTrip = async (
  request: APIRequestContext,
  tripId: string,
) => {
  const response = await request.get(`/trips/${tripId}`)
  expect(response.status()).toBe(200)
  return (await response.json()) as {
    finished: boolean
    destination: string
    fuelLoads: readonly {
      id: string
      creditPaid: boolean
      creditPaidAt: string | null
      fuelDate: string | null
      fuelGuide: string | null
    }[]
  }
}

test('en móvil Inicio enlaza a Créditos y la pantalla muestra total general, desglose y solo créditos activos', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const tripA = seedTrip({
    id: 'flete-creditos-a',
    date: '2026-12-01',
    deliveryDate: '2026-12-15',
    guide: 'FLETE-100',
    origin: 'Maipú',
    destination: 'Rancagua',
    product: 'Asfalto',
    fuelLoads: [
      {
        id: 'shell-1',
        odometer: 1000,
        liters: 40,
        amount: 50000,
        paymentMethod: 'shell',
        fuelDate: '2026-12-14',
        fuelGuide: 'SHELL-1',
        creditPaid: false,
        creditPaidAt: null,
      },
      {
        id: 'copec-2',
        odometer: 1100,
        liters: 30,
        amount: 30000,
        paymentMethod: 'copec',
        fuelDate: '2026-12-10',
        fuelGuide: 'COPEC-2',
        creditPaid: true,
        creditPaidAt: '2026-12-11T10:00:00.000Z',
      },
      {
        id: 'cash-1',
        odometer: 1200,
        liters: 20,
        amount: 10000,
        paymentMethod: 'cash',
        fuelDate: '2026-12-13',
        fuelGuide: 'CASH-1',
      },
    ],
  })
  const tripB = seedTrip({
    id: 'flete-creditos-b',
    date: '2026-12-01',
    deliveryDate: '2026-12-05',
    origin: 'Santiago',
    destination: 'Talca',
    fuelLoads: [
      {
        id: 'copec-3',
        odometer: 1300,
        liters: 25,
        amount: 20000,
        paymentMethod: 'copec',
        fuelDate: '2026-12-05',
        fuelGuide: 'COPEC-3',
        creditPaid: false,
        creditPaidAt: null,
      },
    ],
  })
  const trashedTrip = seedTrip({
    id: 'flete-creditos-papelera',
    date: '2026-12-01',
    deliveryDate: '2026-12-02',
    origin: 'Oculto',
    destination: 'Papelera',
    fuelLoads: [
      {
        id: 'shell-papelera',
        odometer: 1400,
        liters: 10,
        amount: 99999,
        paymentMethod: 'shell',
        fuelDate: '2026-12-02',
        fuelGuide: 'SHELL-PAPELERA',
        creditPaid: false,
        creditPaidAt: null,
      },
    ],
  })
  const finishedTrip = seedTrip({
    id: 'flete-creditos-terminado',
    finished: true,
    date: '2026-11-30',
    deliveryDate: '2026-12-01',
    freightValue: 1000000,
    guide: 'FLETE-FIN',
    origin: 'Antofagasta',
    destination: 'Coquimbo',
    product: 'Carga general',
    fuelLoads: [
      {
        id: 'shell-4',
        odometer: 1500,
        liters: 20,
        amount: 40000,
        paymentMethod: 'shell',
        fuelDate: '2026-12-01',
        fuelGuide: 'FIN-4',
        creditPaid: false,
        creditPaidAt: null,
      },
    ],
  })

  await seedApiTripsWithExpenses(page, request, [
    tripA,
    tripB,
    trashedTrip,
    finishedTrip,
  ])
  await trashTripViaApi(request, trashedTrip.id)

  await page.goto('/')
  const homeLink = page
    .getByRole('main')
    .getByRole('link', { name: 'Créditos', exact: true })
  await expect(homeLink).toBeVisible()
  await expect(homeLink).toHaveAttribute('href', '/creditos')
  await expect(homeLink).not.toContainText('$')
  await homeLink.click()
  await expect(page).toHaveURL('/creditos')
  await expect(page.getByRole('heading', { level: 1, name: 'Créditos' })).toBeVisible()

  const summary = creditsSummary(page)
  await expect(summary.getByText('Total general', { exact: true })).toBeVisible()
  await expect(summary.getByText('$140.000', { exact: true })).toBeVisible()
  await expect(summaryRow(page, 'Pendiente')).toContainText('$110.000')
  await expect(summaryRow(page, 'Pagado')).toContainText('$30.000')

  const articles = creditArticles(page)
  await expect(articles).toHaveCount(4)
  await expect(articles.nth(0)).toContainText('SHELL-1')
  await expect(articles.nth(1)).toContainText('COPEC-2')
  await expect(articles.nth(2)).toContainText('COPEC-3')
  await expect(articles.nth(3)).toContainText('FIN-4')

  const shellArticle = creditArticle(page, 'SHELL-1')
  await expect(shellArticle).toContainText('Maipú → Rancagua')
  await expect(shellArticle).toContainText('Guía del flete FLETE-100')
  await expect(shellArticle).toContainText('Shell (crédito)')
  await expect(shellArticle).toContainText('$50.000')
  await expect(shellArticle).toContainText('Pendiente')
  await expect(shellArticle).toContainText('2026-12-14')
  await expect(
    shellArticle.getByRole('link', { name: 'Editar flete', exact: true }),
  ).toHaveAttribute('href', '/fletes/flete-creditos-a/editar')
  await expect(
    shellArticle.getByRole('button', { name: 'Marcar pagado', exact: true }),
  ).toBeVisible()

  const paidArticle = creditArticle(page, 'COPEC-2')
  await expect(paidArticle).toContainText('Copec (crédito)')
  await expect(paidArticle).toContainText('$30.000')
  await expect(paidArticle).toContainText('Pagado')
  await expect(paidArticle).toContainText('Pagado el')
  await expect(
    paidArticle.getByRole('button', { name: 'Volver a pendiente', exact: true }),
  ).toBeVisible()

  await expect(creditArticle(page, 'FIN-4')).toContainText('Antofagasta → Coquimbo')
  await expect(creditsScreen(page)).not.toContainText('CASH-1')
  await expect(creditsScreen(page)).not.toContainText('Efectivo')
  await expect(creditsScreen(page)).not.toContainText('SHELL-PAPELERA')
  await expect(creditsScreen(page)).not.toContainText('$99.999')
  await expect(creditsScreen(page)).not.toContainText('Oculto → Papelera')
})

test('los créditos se filtran por estado y búsqueda, y se paginan de a cuatro por fecha descendente', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const trip = seedTrip({
    id: 'flete-creditos-filtros',
    date: '2026-12-01',
    deliveryDate: '2026-12-15',
    guide: 'FLETE-FILTROS',
    origin: 'Santiago',
    destination: 'Rancagua',
    product: 'Asfalto',
    fuelLoads: [
      {
        id: 'load-1',
        odometer: 1000,
        liters: 10,
        amount: 10000,
        paymentMethod: 'shell',
        fuelDate: '2026-12-01',
        fuelGuide: 'G-01',
        creditPaid: false,
        creditPaidAt: null,
      },
      {
        id: 'load-2',
        odometer: 1010,
        liters: 20,
        amount: 20000,
        paymentMethod: 'copec',
        fuelDate: '2026-12-02',
        fuelGuide: 'G-02',
        creditPaid: false,
        creditPaidAt: null,
      },
      {
        id: 'load-3',
        odometer: 1020,
        liters: 30,
        amount: 30000,
        paymentMethod: 'shell',
        fuelDate: '2026-12-03',
        fuelGuide: 'G-03',
        creditPaid: true,
        creditPaidAt: '2026-12-04T12:00:00.000Z',
      },
      {
        id: 'load-4',
        odometer: 1030,
        liters: 40,
        amount: 40000,
        paymentMethod: 'copec',
        fuelDate: '2026-12-04',
        fuelGuide: 'G-04',
        creditPaid: false,
        creditPaidAt: null,
      },
      {
        id: 'load-5',
        odometer: 1040,
        liters: 50,
        amount: 50000,
        paymentMethod: 'shell',
        fuelDate: '2026-12-05',
        fuelGuide: 'G-05',
        creditPaid: true,
        creditPaidAt: '2026-12-06T12:00:00.000Z',
      },
      {
        id: 'load-6',
        odometer: 1050,
        liters: 60,
        amount: 60000,
        paymentMethod: 'copec',
        fuelDate: '2026-12-06',
        fuelGuide: 'G-06',
        creditPaid: false,
        creditPaidAt: null,
      },
    ],
  })
  await seedApiTripsWithExpenses(page, request, [trip])
  await page.goto('/creditos')

  await expect(summaryRow(page, 'Total general')).toContainText('$210.000')
  await expect(summaryRow(page, 'Pendiente')).toContainText('$130.000')
  await expect(summaryRow(page, 'Pagado')).toContainText('$80.000')

  const articles = creditArticles(page)
  await expect(articles).toHaveCount(4)
  await expect(articles.nth(0)).toContainText('G-06')
  await expect(articles.nth(1)).toContainText('G-05')
  await expect(articles.nth(2)).toContainText('G-04')
  await expect(articles.nth(3)).toContainText('G-03')

  const paginator = page.getByRole('group', { name: 'Paginación de créditos' })
  await expect(paginator).toBeVisible()
  await paginator.getByRole('button', { name: 'Página 2', exact: true }).click()
  await expect(articles).toHaveCount(2)
  await expect(articles.nth(0)).toContainText('G-02')
  await expect(articles.nth(1)).toContainText('G-01')

  await paginator.getByRole('button', { name: 'Página anterior', exact: true }).click()
  await expect(articles).toHaveCount(4)
  await expect(articles.nth(0)).toContainText('G-06')

  const statusFilters = page.getByRole('group', { name: 'Filtrar créditos por estado' })
  await statusFilters.getByRole('button', { name: 'Pendiente', exact: true }).click()
  await expect(
    statusFilters.getByRole('button', { name: 'Pendiente', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(articles).toHaveCount(4)
  await expect(page.getByRole('group', { name: 'Paginación de créditos' })).toHaveCount(0)
  for (const guide of ['G-06', 'G-04', 'G-02', 'G-01']) {
    await expect(creditArticle(page, guide)).toBeVisible()
  }
  await expect(creditArticle(page, 'G-05')).toHaveCount(0)
  await expect(creditArticle(page, 'G-03')).toHaveCount(0)

  await statusFilters.getByRole('button', { name: 'Pagado', exact: true }).click()
  await expect(articles).toHaveCount(2)
  await expect(articles.nth(0)).toContainText('G-05')
  await expect(articles.nth(1)).toContainText('G-03')

  await statusFilters.getByRole('button', { name: 'Todos', exact: true }).click()
  const search = creditsScreen(page).getByLabel('Buscar por guía o flete', { exact: true })
  await search.fill('G-02')
  await expect(articles).toHaveCount(1)
  await expect(articles.first()).toContainText('G-02')

  await search.fill('FLETE-FILTROS')
  await expect(articles).toHaveCount(4)
  await expect(page.getByRole('group', { name: 'Paginación de créditos' })).toBeVisible()

  await search.fill('no-existe')
  await expect(
    page.getByRole('status').filter({ hasText: 'No hay créditos que coincidan con el filtro.' }),
  ).toBeVisible()
  await expect(summaryRow(page, 'Total general')).toContainText('$210.000')

  await search.fill('')
  await expect(articles).toHaveCount(4)
  await expect(articles.nth(0)).toContainText('G-06')
})

test('marcar pagado pide confirmación, guarda fecha y hora reversibles y funciona en fletes terminados', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const activeTrip = seedTrip({
    id: 'flete-credito-activo',
    date: '2026-12-01',
    deliveryDate: '2026-12-15',
    guide: 'FA-1',
    origin: 'Maipú',
    destination: 'Rancagua',
    product: 'Asfalto',
    fuelLoads: [
      {
        id: 'load-activo',
        odometer: 1000,
        liters: 40,
        amount: 95000,
        paymentMethod: 'shell',
        fuelDate: '2026-12-14',
        fuelGuide: 'PAGO-ACTIVO',
        creditPaid: false,
        creditPaidAt: null,
      },
    ],
  })
  const finishedTrip = seedTrip({
    id: 'flete-credito-terminado',
    finished: true,
    date: '2026-11-30',
    deliveryDate: '2026-12-01',
    freightValue: 1000000,
    guide: 'FB-1',
    origin: 'Santiago',
    destination: 'Temuco',
    product: 'Carga general',
    fuelLoads: [
      {
        id: 'load-terminado',
        odometer: 2000,
        liters: 20,
        amount: 40000,
        paymentMethod: 'copec',
        fuelDate: '2026-12-01',
        fuelGuide: 'PAGO-TERMINADO',
        creditPaid: false,
        creditPaidAt: null,
      },
    ],
  })
  await seedApiTripsWithExpenses(page, request, [activeTrip, finishedTrip])
  await page.goto('/creditos')

  await expect(summaryRow(page, 'Total general')).toContainText('$135.000')
  await expect(summaryRow(page, 'Pendiente')).toContainText('$135.000')
  await expect(summaryRow(page, 'Pagado')).toContainText('$0')

  const activeArticle = creditArticle(page, 'PAGO-ACTIVO')
  await expect(activeArticle).toContainText('Pendiente')
  await activeArticle.getByRole('button', { name: 'Marcar pagado', exact: true }).click()
  let dialog = page.getByRole('dialog', { name: '¿Marcar este crédito como pagado?' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText(
    'Se guardará la fecha y hora actual como momento del pago. Podrás volver a Pendiente cuando quieras.',
  )
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(activeArticle).toContainText('Pendiente')
  expect((await storedTrip(request, activeTrip.id)).fuelLoads[0]?.creditPaid).toBe(false)

  await activeArticle.getByRole('button', { name: 'Marcar pagado', exact: true }).click()
  dialog = page.getByRole('dialog', { name: '¿Marcar este crédito como pagado?' })
  await dialog.getByRole('button', { name: 'Sí, marcar pagado', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(activeArticle).toContainText('Pagado')
  await expect(activeArticle).toContainText('Pagado el')
  await expect(
    activeArticle.getByRole('button', { name: 'Volver a pendiente', exact: true }),
  ).toBeVisible()
  await expect(summaryRow(page, 'Pendiente')).toContainText('$40.000')
  await expect(summaryRow(page, 'Pagado')).toContainText('$95.000')

  const paidLoad = (await storedTrip(request, activeTrip.id)).fuelLoads[0]
  expect(paidLoad?.creditPaid).toBe(true)
  expect(paidLoad?.creditPaidAt).not.toBeNull()
  expect(Number.isNaN(Date.parse(paidLoad?.creditPaidAt ?? ''))).toBe(false)

  await activeArticle.getByRole('button', { name: 'Volver a pendiente', exact: true }).click()
  dialog = page.getByRole('dialog', { name: '¿Volver a pendiente?' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText(
    'Se borrará la fecha y hora del pago y el crédito volverá a quedar Pendiente.',
  )
  await dialog.getByRole('button', { name: 'Sí, volver a pendiente', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(activeArticle).toContainText('Pendiente')
  await expect(activeArticle).not.toContainText('Pagado el')
  await expect(summaryRow(page, 'Pendiente')).toContainText('$135.000')
  await expect(summaryRow(page, 'Pagado')).toContainText('$0')
  const pendingLoad = (await storedTrip(request, activeTrip.id)).fuelLoads[0]
  expect(pendingLoad?.creditPaid).toBe(false)
  expect(pendingLoad?.creditPaidAt).toBeNull()

  const finishedArticle = creditArticle(page, 'PAGO-TERMINADO')
  await finishedArticle.getByRole('button', { name: 'Marcar pagado', exact: true }).click()
  dialog = page.getByRole('dialog', { name: '¿Marcar este crédito como pagado?' })
  await dialog.getByRole('button', { name: 'Sí, marcar pagado', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(finishedArticle).toContainText('Pagado')
  await expect(summaryRow(page, 'Pendiente')).toContainText('$95.000')
  await expect(summaryRow(page, 'Pagado')).toContainText('$40.000')

  const storedFinished = await storedTrip(request, finishedTrip.id)
  expect(storedFinished.finished).toBe(true)
  expect(storedFinished.fuelLoads[0]?.creditPaid).toBe(true)
})

test('un crédito histórico sin fecha ni guía se muestra con Falta completar y se regulariza desde el editor', async ({
  page,
  request,
}) => {
  const tripId = 'flete-credito-legacy'
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-12-01',
      deliveryDate: '2026-12-10',
      guide: 'LEG-100',
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'Asfalto',
      fuelLoads: [
        {
          id: 'legacy-credit-load',
          odometer: 1300,
          liters: 50,
          amount: 60000,
          paymentMethod: 'shell',
          fuelDate: '2026-12-09',
          fuelGuide: 'LEGACY-1',
          creditPaid: false,
          creditPaidAt: null,
        },
      ],
    }),
  ])

  const rewriteLegacy = (value: unknown): unknown => {
    if (typeof value !== 'object' || value === null) return value
    const trip = value as Record<string, unknown>
    if (!Array.isArray(trip['fuelLoads'])) return value
    return {
      ...trip,
      fuelLoads: trip['fuelLoads'].map((raw) => {
        if (typeof raw !== 'object' || raw === null) return raw
        const load = raw as Record<string, unknown>
        return load['id'] === 'legacy-credit-load'
          ? { ...load, fuelDate: null, fuelGuide: null }
          : raw
      }),
    }
  }

  await page.route('**/trips', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue()
      return
    }
    const response = await route.fetch()
    const payload: unknown = await response.json()
    const rewritten = Array.isArray(payload) ? payload.map(rewriteLegacy) : payload
    await route.fulfill({ response, json: rewritten })
  })
  await page.route('**/trips/*', async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue()
      return
    }
    const response = await route.fetch()
    await route.fulfill({ response, json: rewriteLegacy(await response.json()) })
  })

  await page.goto('/creditos')
  const article = creditArticle(page, 'Maipú → Rancagua')
  await expect(article).toHaveCount(1)
  await expect(article.getByText('Falta completar', { exact: true })).toHaveCount(2)
  await expect(article).toContainText('Shell (crédito)')
  await expect(article).toContainText('$60.000')
  await expect(article).toContainText('Pendiente')
  await expect(summaryRow(page, 'Total general')).toContainText('$60.000')

  await article.getByRole('link', { name: 'Editar flete', exact: true }).click()
  await expect(page).toHaveURL(`/fletes/${tripId}/editar`)
  await selectTripTab(page, 'Combustible y odómetro')
  const load = fuelLoadGroup(page, 1)
  await expect(load.getByLabel('Fecha de carga', { exact: true })).toHaveValue('')
  await expect(load.getByLabel('Número de guía', { exact: true })).toHaveValue('')
  await expect(load.getByText('Falta completar', { exact: true })).toHaveCount(2)

  await page.unroute('**/trips')
  await page.unroute('**/trips/*')
  await load.getByLabel('Fecha de carga', { exact: true }).fill('2026-12-12')
  await load.getByLabel('Número de guía', { exact: true }).fill('REG-1')
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const stored = await storedTrip(request, tripId)
  expect(stored.fuelLoads[0]?.fuelDate).toBe('2026-12-12')
  expect(stored.fuelLoads[0]?.fuelGuide).toBe('REG-1')
  expect(stored.fuelLoads[0]?.creditPaid).toBe(false)

  await page.goto('/creditos')
  const updated = creditArticle(page, 'REG-1')
  await expect(updated).toBeVisible()
  await expect(updated.getByText('2026-12-12', { exact: true })).toBeVisible()
  await expect(updated.getByText('Falta completar', { exact: true })).toHaveCount(0)
})
