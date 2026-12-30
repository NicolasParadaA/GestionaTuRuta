import {
  E2E_DEFAULT_USER,
  expect,
  submitLogin,
  test,
  type APIRequestContext,
  type Page,
} from '../fixtures'
import { seedApiTripsWithExpenses, seedTrip } from '../support'

/**
 * S13 — comportamiento offline de extremo a extremo con la API real y almacenamiento local del
 * navegador.
 *
 * Cubre el aviso superior que distingue cliente sin conexión de servidor caído, la cola FIFO con
 * badge por crédito y sincronización automática al volver la red, los tres caminos de resolución
 * de conflictos (Reintentar, Descartar local y Recargar servidor), el arranque en frío con sesión
 * guardada, el bloqueo de cierre de sesión con pendientes y la limpieza de sesión ante un 401 sin
 * perder la cola pendiente. El service worker solo existe en producción; por eso la falta de red
 * se simula con `context.setOffline`, intercepción de respuestas y eventos de conexión.
 */

const creditTripId = 'flete-credito-offline'
const creditLoadId = 'carga-credito-offline'
const creditGuide = 'E2E-OFFLINE'

type StoredCreditLoad = {
  id: string
  creditPaid: boolean
  creditPaidAt: string | null
}

type StoredTrip = {
  destination: string
  finished: boolean
  fuelLoads: StoredCreditLoad[]
}

function creditTrip(overrides: Parameters<typeof seedTrip>[0] = {}) {
  return seedTrip({
    id: creditTripId,
    date: '2026-12-14',
    deliveryDate: '2026-12-15',
    freightValue: 1000000,
    guide: 'F-100',
    origin: 'Maipú',
    destination: 'Rancagua',
    product: 'Asfalto',
    fuelLoads: [
      {
        id: creditLoadId,
        odometer: 1200,
        liters: 100,
        amount: 95000,
        paymentMethod: 'shell',
        fuelDate: '2026-12-14',
        fuelGuide: creditGuide,
        creditPaid: false,
        creditPaidAt: null,
      },
    ],
    ...overrides,
  })
}

async function seedCreditTrip(
  page: Page,
  request: APIRequestContext,
  overrides: Parameters<typeof seedTrip>[0] = {},
): Promise<void> {
  await seedApiTripsWithExpenses(page, request, [creditTrip(overrides)])
}

const nav = (page: Page) =>
  page.getByRole('navigation', { name: 'Navegación principal' })

const creditsScreen = (page: Page) =>
  page.getByRole('region', { name: 'Créditos', exact: true })

const creditArticle = (page: Page, text: string = creditGuide) =>
  creditsScreen(page).getByRole('article').filter({ hasText: text })

const statusBannerWith = (page: Page, text: string) =>
  page.getByRole('status').filter({ hasText: text })

async function openCredits(page: Page): Promise<void> {
  await page.goto('/creditos')
  await expect(page.getByRole('heading', { level: 1, name: 'Créditos' })).toBeVisible()
  await expect(creditArticle(page)).toBeVisible()
}

async function goOffline(page: Page): Promise<void> {
  await page.context().setOffline(true)
  await page.evaluate(() => {
    window.dispatchEvent(new Event('offline'))
  })
}

async function goOnline(page: Page): Promise<void> {
  await page.context().setOffline(false)
  await page.evaluate(() => {
    window.dispatchEvent(new Event('online'))
  })
}

async function confirmMarkCreditPaid(page: Page): Promise<void> {
  const article = creditArticle(page)
  await article.getByRole('button', { name: 'Marcar pagado', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '¿Marcar este crédito como pagado?' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Sí, marcar pagado', exact: true }).click()
  await expect(dialog).toBeHidden()
}

async function readStoredTrip(
  request: APIRequestContext,
  tripId: string = creditTripId,
): Promise<StoredTrip> {
  const response = await request.get(`/trips/${tripId}`)
  expect(response.status()).toBe(200)
  return (await response.json()) as StoredTrip
}

test('el aviso superior distingue cliente sin conexión de servidor caído y Reintentar limpia el aviso', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    `Hola, ${E2E_DEFAULT_USER.name}`,
  )
  await expect(statusBannerWith(page, 'Sin conexión a internet')).toHaveCount(0)

  await goOffline(page)
  const offlineBanner = statusBannerWith(page, 'Sin conexión a internet')
  await expect(offlineBanner).toBeVisible()
  await expect(offlineBanner).toHaveClass(/bg-amber-50/)
  await expect(offlineBanner).toContainText('Sin conexión a internet')
  await expect(offlineBanner).toContainText(
    'Sin internet no podrás iniciar sesión ni recuperar tu contraseña; si ya tenías sesión, tus cambios se sincronizarán al volver.',
  )
  await expect(offlineBanner.getByRole('button', { name: 'Reintentar', exact: true })).toBeVisible()

  await page.route('**/health', async (route) => {
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: { message: 'servicio no disponible' } }),
    })
  })
  const failedHealth = page.waitForResponse('**/health')
  await goOnline(page)
  await failedHealth

  const serverBanner = statusBannerWith(page, 'Problemas con el servidor de la app')
  await expect(serverBanner).toBeVisible()
  await expect(serverBanner).toHaveClass(/bg-red-50/)
  await expect(serverBanner).toContainText(
    'El servidor de la app no responde. Iniciar sesión requiere conexión; tus cambios locales quedan guardados y puedes reintentar.',
  )
  await expect(serverBanner.getByRole('button', { name: 'Reintentar', exact: true })).toBeVisible()

  await page.unroute('**/health')
  await serverBanner.getByRole('button', { name: 'Reintentar', exact: true }).click()
  await expect(statusBannerWith(page, 'Problemas con el servidor de la app')).toHaveCount(0)
})

test('sin conexión un crédito queda pendiente con su badge y se sincroniza al volver la red', async ({
  page,
  request,
}) => {
  await seedCreditTrip(page, request)
  await openCredits(page)
  await expect(creditArticle(page)).toContainText('Pendiente')

  await goOffline(page)
  await confirmMarkCreditPaid(page)

  await expect(creditArticle(page)).toContainText('Pagado')
  await expect(creditArticle(page)).toContainText('Pendiente de sincronizar')
  const offlineBanner = statusBannerWith(page, 'Sin conexión a internet')
  await expect(offlineBanner).toContainText('1 cambio pendiente de sincronizar')
  expect((await readStoredTrip(request)).fuelLoads[0]?.creditPaid).toBe(false)

  await goOnline(page)
  await expect(creditArticle(page)).not.toContainText('Pendiente de sincronizar')
  await expect(statusBannerWith(page, 'Sin conexión a internet')).toHaveCount(0)
  await expect(creditArticle(page)).toContainText('Pagado')
  await expect
    .poll(async () => (await readStoredTrip(request)).fuelLoads[0]?.creditPaid)
    .toBe(true)
  expect((await readStoredTrip(request)).fuelLoads[0]?.creditPaidAt).not.toBeNull()
})

for (const scenario of [
  { action: 'retry', button: 'Reintentar', expectPaid: true },
  { action: 'discard', button: 'Descartar local', expectPaid: false },
  { action: 'reload', button: 'Recargar servidor', expectPaid: false },
] as const) {
  test(`un conflicto de sincronización ofrece ambos estados y resuelve con ${scenario.button}`, async ({
    page,
    request,
  }) => {
    await seedCreditTrip(page, request)
    await openCredits(page)
    await goOffline(page)
    await confirmMarkCreditPaid(page)
    await expect(creditArticle(page)).toContainText('Pendiente de sincronizar')

    const serverTrip = await readStoredTrip(request)
    const updateResponse = await request.put(`/trips/${creditTripId}`, {
      data: { ...serverTrip, destination: 'Valparaíso' },
    })
    expect(updateResponse.status()).toBe(200)

    await goOnline(page)
    const dialog = page.getByRole('dialog', { name: 'Conflicto de sincronización' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('Conflicto 1 de 1')
    await expect(dialog).toContainText('Cambiar estado de pago del crédito')
    await expect(dialog).toContainText(`carga ${creditGuide}`)
    await expect(dialog).toContainText(
      'Los datos cambiaron en el servidor después de tu último cambio local.',
    )
    await expect(
      dialog.getByRole('region', { name: 'Tu cambio local', exact: true }),
    ).toBeVisible()
    await expect(
      dialog.getByRole('region', { name: 'Estado en el servidor', exact: true }),
    ).toBeVisible()

    const differences = dialog.getByRole('region', {
      name: 'Diferencias entre tu cambio local y el servidor',
      exact: true,
    })
    const destinationDifference = differences.getByRole('listitem').filter({ hasText: 'Destino' })
    await expect(destinationDifference).toContainText('Local: Rancagua')
    await expect(destinationDifference).toContainText('Servidor: Valparaíso')
    const creditDifference = differences
      .getByRole('listitem')
      .filter({ hasText: `Crédito (${creditGuide})` })
    await expect(creditDifference).toContainText('Local: Pagado')
    await expect(creditDifference).toContainText('Servidor: Pendiente')

    for (const label of ['Reintentar', 'Descartar local', 'Recargar servidor']) {
      await expect(dialog.getByRole('button', { name: label, exact: true })).toBeVisible()
    }
    const pausedBanner = statusBannerWith(page, 'Sincronización en pausa')
    await expect(pausedBanner).toContainText(
      '1 conflicto de sincronización sin resolver. La cola está en pausa.',
    )

    await dialog.getByRole('button', { name: scenario.button, exact: true }).click()
    await expect(dialog).toBeHidden()
    await expect(statusBannerWith(page, 'Sincronización en pausa')).toHaveCount(0)
    await expect(creditArticle(page)).toContainText('Maipú → Valparaíso')

    if (scenario.expectPaid) {
      await expect(creditArticle(page)).toContainText('Pagado')
      await expect
        .poll(async () => (await readStoredTrip(request)).fuelLoads[0]?.creditPaid)
        .toBe(true)
    } else {
      await expect(creditArticle(page)).toContainText('Pendiente')
      expect((await readStoredTrip(request)).fuelLoads[0]?.creditPaid).toBe(false)
    }
    expect((await readStoredTrip(request)).destination).toBe('Valparaíso')
  })
}

test('con sesión guardada la app abre sin conexión y muestra los datos locales sin pedir la API', async ({
  page,
  request,
}) => {
  await seedCreditTrip(page, request)
  await page.goto('/fletes')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Mis fletes' }),
  ).toBeVisible()
  await expect(page.getByRole('main').getByText('Maipú → Rancagua')).toBeVisible()

  let tripsRequests = 0
  await page.route('**/auth/me', async (route) => {
    await route.abort('internetdisconnected')
  })
  await page.route('**/trips', async (route) => {
    tripsRequests += 1
    await route.abort('internetdisconnected')
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    })
  })

  await page.reload()
  await expect(
    page.getByRole('heading', { level: 1, name: 'Mis fletes' }),
  ).toBeVisible()
  await expect(page.getByRole('main').getByText('Maipú → Rancagua')).toBeVisible()
  await expect(statusBannerWith(page, 'Sin conexión a internet')).toBeVisible()
  expect(tripsRequests).toBe(0)
})

test('con cambios pendientes el cierre de sesión se bloquea, permite reintentar y solo sale al sincronizar', async ({
  page,
  request,
}) => {
  await seedCreditTrip(page, request)
  await openCredits(page)
  await nav(page).getByRole('link', { name: 'Menú inicio', exact: true }).click()
  await expect(
    page.getByRole('heading', { level: 1, name: `Hola, ${E2E_DEFAULT_USER.name}` }),
  ).toBeVisible()
  await nav(page).getByRole('link', { name: 'Créditos', exact: true }).click()
  await expect(creditArticle(page)).toBeVisible()

  await goOffline(page)
  await confirmMarkCreditPaid(page)
  await expect(creditArticle(page)).toContainText('Pendiente de sincronizar')

  await nav(page).getByRole('link', { name: 'Menú inicio', exact: true }).click()
  const homeLogout = page.getByRole('main').getByRole('button', {
    name: 'Cerrar sesión',
    exact: true,
  })
  await expect(homeLogout).toBeVisible()
  await expect(statusBannerWith(page, '1 cambio pendiente de sincronizar')).toBeVisible()
  await homeLogout.click()

  let dialog = page.getByRole('dialog', { name: '¿Cerrar sesión?' })
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText(
    'Tienes 1 cambio pendiente de sincronizar. Para proteger tus datos, sincronízalos antes de cerrar sesión. No se descartará ningún cambio.',
  )
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL('/')
  await expect(statusBannerWith(page, '1 cambio pendiente de sincronizar')).toBeVisible()

  await homeLogout.click()
  dialog = page.getByRole('dialog', { name: '¿Cerrar sesión?' })
  await dialog.getByRole('button', { name: 'Sincronizar ahora', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText(
    'Aún quedan 1 cambio pendiente de sincronizar. Revisa la conexión e inténtalo de nuevo.',
  )
  await expect(dialog).toBeVisible()
  expect((await readStoredTrip(request)).fuelLoads[0]?.creditPaid).toBe(false)

  await goOnline(page)
  await dialog.getByRole('button', { name: 'Sincronizar ahora', exact: true }).click()
  const confirmLogout = page.getByRole('dialog', { name: '¿Cerrar sesión?' })
  await expect(
    confirmLogout.getByRole('button', { name: 'Sí, cerrar sesión', exact: true }),
  ).toBeVisible()
  await confirmLogout.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page).toHaveURL('/')
  await expect(statusBannerWith(page, '1 cambio pendiente de sincronizar')).toHaveCount(0)
  expect((await readStoredTrip(request)).fuelLoads[0]?.creditPaid).toBe(true)

  await nav(page).getByRole('link', { name: 'Créditos', exact: true }).click()
  await expect(creditArticle(page)).toContainText('Pagado')
})

test('un 401 al sincronizar limpia la sesión, vuelve a /login y conserva la cola para después de entrar', async ({
  page,
  request,
}) => {
  await seedCreditTrip(page, request)
  await openCredits(page)
  await goOffline(page)
  await confirmMarkCreditPaid(page)
  await expect(creditArticle(page)).toContainText('Pendiente de sincronizar')

  await page.route('**/trips/*/fuel-loads/*/credit', async (route) => {
    if (route.request().method() === 'PUT') {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'Unauthorized' } }),
      })
      return
    }
    await route.continue()
  })

  await goOnline(page)
  await expect(page).toHaveURL('/login')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Iniciar sesión' }),
  ).toBeVisible()
  await expect(
    page.getByText('Tu sesión expiró. Inicia sesión nuevamente.', { exact: true }),
  ).toBeVisible()
  expect((await readStoredTrip(request)).fuelLoads[0]?.creditPaid).toBe(false)

  await page.unroute('**/trips/*/fuel-loads/*/credit')
  await submitLogin(page)
  await expect(page).toHaveURL('/creditos')
  await expect(creditArticle(page)).toContainText('Pagado')
  await expect
    .poll(async () => (await readStoredTrip(request)).fuelLoads[0]?.creditPaid)
    .toBe(true)
})
