import { E2E_DEFAULT_USER, expect, test } from '../fixtures'
import {
  boxOf,
  currentMonthDate,
  installClock,
  mainRows,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
} from '../support'

/**
 * T4 (S6, S7): las lecturas requeridas sin datos en caché muestran el estado de error compartido
 * con título, copia de conexión y «Reintentar» de 48 px, en vez de contadores en cero, estados
 * vacíos o el resumen mensual. El reintento solo vuelve a pedir las lecturas que fallaron y la
 * cabecera, los filtros, las acciones y la navegación siguen usables.
 */

const greeting = `Hola, ${E2E_DEFAULT_USER.name}`
const genericCopy = 'Revisa tu conexión e inténtalo de nuevo. Tus datos guardados siguen ahí.'
const offlineCopy = 'Sin conexión. Revisa tu internet e inténtalo de nuevo.'

const fail500 = {
  status: 500,
  contentType: 'application/json',
  body: JSON.stringify({ error: { message: 'fallo simulado' } }),
}

test('Inicio muestra el error de carga, conserva sus acciones y reintenta solo la lectura fallida', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  let tripsGets = 0
  let expensesGets = 0
  let failTrips = true
  let retryGate: Promise<void> | null = null
  let releaseRetry = () => {}

  await page.route('**/trips', async (route) => {
    if (route.request().method() === 'GET') {
      tripsGets += 1
      if (failTrips) {
        failTrips = false
        await route.fulfill(fail500)
        return
      }
      if (retryGate !== null) await retryGate
    }
    await route.continue()
  })
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'GET') expensesGets += 1
    await route.continue()
  })

  await installClock(page)
  await page.goto('/')

  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(
    alert.getByRole('heading', { level: 2, name: 'No pudimos cargar el inicio' }),
  ).toBeVisible()
  await expect(alert).toContainText(genericCopy)
  await expect(page.getByRole('main').getByText(/0 fletes registrados/)).toHaveCount(0)
  await expect(page.getByRole('main').getByText(/Combustible y peajes · \$0/)).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Para retomar' })).toHaveCount(0)
  expect(expensesGets).toBe(1)

  // La cabecera, las tres acciones y la navegación siguen disponibles.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(greeting)
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Nuevo flete', exact: true }),
  ).toHaveAttribute('href', '/fletes/nuevo')
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Ver mis fletes', exact: true }),
  ).toHaveAttribute('href', '/fletes')
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Ver mis gastos', exact: true }),
  ).toHaveAttribute('href', '/gastos')

  const retry = alert.getByRole('button', { name: 'Reintentar', exact: true })
  expect((await boxOf(retry)).height).toBeGreaterThanOrEqual(48)

  retryGate = new Promise<void>((resolve) => {
    releaseRetry = resolve
  })
  await retry.click()
  await expect(retry).toBeDisabled()
  await expect(retry).toHaveAttribute('aria-busy', 'true')
  await expect(retry.locator('i.pi-spinner')).toBeVisible()
  await expect(alert.getByRole('heading', { name: 'No pudimos cargar el inicio' })).toBeVisible()
  await expect.poll(() => tripsGets).toBe(2)
  expect(expensesGets).toBe(1)

  releaseRetry()
  await expect(alert).toHaveCount(0)
  await expect(
    page.getByRole('main').getByText('0 fletes registrados · 0 en borrador', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText('Combustible y peajes · $0', { exact: true }),
  ).toBeVisible()
  expect(tripsGets).toBe(2)
  expect(expensesGets).toBe(1)
})

test('Mis fletes muestra el error sin estado vacío ni contador en cero y recupera al reintentar', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'flete-error-lista',
      date: currentMonthDate,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'ca-24 Asfalto',
    }),
  ])
  let tripsGets = 0
  let expensesGets = 0
  let failTrips = true

  await page.route('**/trips', async (route) => {
    if (route.request().method() === 'GET' && route.request().url().endsWith('/trips')) {
      tripsGets += 1
      if (failTrips) {
        failTrips = false
        await route.fulfill(fail500)
        return
      }
    }
    await route.continue()
  })
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'GET') expensesGets += 1
    await route.continue()
  })

  await page.goto('/fletes')

  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(
    alert.getByRole('heading', { level: 2, name: 'No pudimos cargar los fletes' }),
  ).toBeVisible()
  await expect(alert).toContainText(genericCopy)
  await expect(page.getByRole('main').getByText('No hay fletes registrados')).toHaveCount(0)
  await expect(page.getByRole('main').getByText(/0 registros/)).toHaveCount(0)
  expect(expensesGets).toBe(1)

  // Cabecera, filtros y acciones siguen usables mientras se muestra el error.
  await expect(page.getByRole('heading', { level: 1, name: 'Mis fletes' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Filtrar fletes' })).toBeVisible()
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Papelera', exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Nuevo flete', exact: true }),
  ).toHaveCount(0)

  const retry = alert.getByRole('button', { name: 'Reintentar', exact: true })
  expect((await boxOf(retry)).height).toBeGreaterThanOrEqual(48)
  await retry.click()

  await expect(alert).toHaveCount(0)
  await expect(mainRows(page)).toHaveCount(1)
  await expect(mainRows(page).first()).toContainText('Maipú → Rancagua')
  expect(tripsGets).toBe(2)
  expect(expensesGets).toBe(1)
})

test('Mis gastos no muestra el resumen en cero ni el estado vacío ante un fallo requerido', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-error-gastos',
        date: currentMonthDate,
        origin: 'Maipú',
        destination: 'Rancagua',
        product: 'ca-24 Asfalto',
      }),
    ],
    [
      seedExpense({
        id: 'gasto-error-carga',
        tripId: 'flete-error-gastos',
        date: currentMonthDate,
        concept: 'Peaje',
        amount: 4000,
        category: 'toll',
      }),
    ],
  )
  let tripsGets = 0
  let expensesGets = 0
  let failExpenses = true
  let retryGate: Promise<void> | null = null
  let releaseRetry = () => {}

  await page.route('**/trips', async (route) => {
    if (route.request().method() === 'GET') tripsGets += 1
    await route.continue()
  })
  await page.route('**/expenses', async (route) => {
    if (route.request().method() === 'GET') {
      expensesGets += 1
      if (failExpenses) {
        failExpenses = false
        await route.fulfill(fail500)
        return
      }
      if (retryGate !== null) await retryGate
    }
    await route.continue()
  })

  await page.goto('/gastos')

  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(
    alert.getByRole('heading', { level: 2, name: 'No pudimos cargar los gastos' }),
  ).toBeVisible()
  await expect(alert).toContainText(genericCopy)
  await expect(
    page.getByRole('main').getByText(/Todavía no hay gastos guardados/),
  ).toHaveCount(0)
  await expect(page.getByRole('main').getByText(/0 registros/)).toHaveCount(0)
  await expect(page.getByRole('main').getByText('$0', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('complementary', { name: 'Resumen mensual' })).toHaveCount(0)
  expect(tripsGets).toBe(1)

  // Cabecera, filtros y acción principal siguen disponibles.
  await expect(page.getByRole('heading', { level: 1, name: 'Mis gastos' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Filtrar gastos' })).toBeVisible()
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Anotar gasto en flete', exact: true }),
  ).toBeVisible()

  const retry = alert.getByRole('button', { name: 'Reintentar', exact: true })
  expect((await boxOf(retry)).height).toBeGreaterThanOrEqual(48)
  retryGate = new Promise<void>((resolve) => {
    releaseRetry = resolve
  })
  await retry.click()
  await expect(retry).toBeDisabled()
  await expect(retry).toHaveAttribute('aria-busy', 'true')
  await expect(retry.locator('i.pi-spinner')).toBeVisible()
  await expect.poll(() => expensesGets).toBe(2)
  expect(tripsGets).toBe(1)

  releaseRetry()
  await expect(alert).toHaveCount(0)
  await expect(mainRows(page).filter({ hasText: 'Peaje' })).toHaveCount(1)
  expect(expensesGets).toBe(2)
  expect(tripsGets).toBe(1)
})

test('el editor distingue el fallo offline del flete inexistente y recupera al reintentar', async ({
  page,
  request,
}) => {
  const tripId = 'flete-error-offline'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: currentMonthDate,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'ca-24 Asfalto',
    }),
  ])
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true })
  })
  let failTrip = true
  await page.route(`**/trips/${tripId}`, async (route) => {
    if (route.request().method() === 'GET' && failTrip) {
      failTrip = false
      await route.abort('internetdisconnected')
      return
    }
    await route.continue()
  })

  await page.goto(`/fletes/${tripId}/editar`)

  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(
    alert.getByRole('heading', { level: 1, name: 'No pudimos cargar el flete' }),
  ).toBeVisible()
  await expect(alert).toContainText(offlineCopy)
  await expect(page.getByRole('heading', { name: 'No encontramos ese flete' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Editar flete' })).toHaveCount(0)

  const retry = alert.getByRole('button', { name: 'Reintentar', exact: true })
  expect((await boxOf(retry)).height).toBeGreaterThanOrEqual(48)
  await retry.click()

  await expect(alert).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await expect(page.getByLabel('Origen', { exact: true })).toHaveValue('Maipú')
})

test('un corte de red en el editor muestra la copia genérica y el reintento recupera el flete', async ({
  page,
  request,
}) => {
  const tripId = 'flete-error-red'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: currentMonthDate,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'ca-24 Asfalto',
    }),
  ])
  let failTrip = true
  await page.route(`**/trips/${tripId}`, async (route) => {
    if (route.request().method() === 'GET' && failTrip) {
      failTrip = false
      await route.abort('failed')
      return
    }
    await route.continue()
  })

  await page.goto(`/fletes/${tripId}/editar`)

  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert).toContainText(genericCopy)
  await expect(page.getByRole('heading', { name: 'No encontramos ese flete' })).toHaveCount(0)

  await alert.getByRole('button', { name: 'Reintentar', exact: true }).click()
  await expect(alert).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await expect(page.getByLabel('Destino', { exact: true })).toHaveValue('Rancagua')
})

test('si un refetch de fondo falla con datos cacheados, la pantalla conserva los datos sin error', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-cache-fallo-fondo',
        date: currentMonthDate,
        origin: 'Maipú',
        destination: 'Rancagua',
        product: 'ca-24 Asfalto',
      }),
    ],
    undefined,
    { clock: false },
  )
  await installClock(page)
  let tripsGets = 0
  await page.route('**/trips', async (route) => {
    if (route.request().method() === 'GET' && route.request().url().endsWith('/trips')) {
      tripsGets += 1
      if (tripsGets > 1) {
        await route.fulfill(fail500)
        return
      }
    }
    await route.continue()
  })

  await page.goto('/')
  await expect(
    page.getByRole('main').getByText('1 flete · 0 en borrador', { exact: true }),
  ).toBeVisible()
  expect(tripsGets).toBe(1)

  // Pasado el staleTime, volver a montar la lista dispara un refetch de fondo que falla.
  await page.clock.fastForward(61_000)
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Ver mis fletes', exact: true })
    .click()
  await expect(page).toHaveURL('/fletes')
  await expect.poll(() => tripsGets).toBe(2)

  await expect(mainRows(page)).toHaveCount(1)
  await expect(mainRows(page).first()).toContainText('Maipú → Rancagua')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'No pudimos cargar los fletes' })).toHaveCount(0)
  await expect(page.getByRole('status').filter({ hasText: 'Cargando' })).toHaveCount(0)
})

test('con el navegador sin conexión el reintento muestra la copia offline y recupera al volver la red', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'flete-offline-context',
      date: currentMonthDate,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'ca-24 Asfalto',
    }),
  ])
  let tripsGets = 0
  let failTrips = true
  await page.route('**/trips', async (route) => {
    if (route.request().method() === 'GET' && route.request().url().endsWith('/trips')) {
      tripsGets += 1
      if (failTrips) {
        failTrips = false
        await route.fulfill(fail500)
        return
      }
    }
    await route.continue()
  })

  await page.goto('/fletes')
  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert).toContainText(genericCopy)

  await page.context().setOffline(true)
  const retry = alert.getByRole('button', { name: 'Reintentar', exact: true })
  await retry.click()
  await expect(alert).toContainText(offlineCopy)
  await expect(page.getByRole('heading', { level: 1, name: 'Mis fletes' })).toBeVisible()
  await expect(page.getByRole('main').getByText('No hay fletes registrados')).toHaveCount(0)
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Papelera', exact: true }),
  ).toBeVisible()

  await page.context().setOffline(false)
  await retry.click()
  await expect(alert).toHaveCount(0)
  await expect(mainRows(page)).toHaveCount(1)
  await expect(mainRows(page).first()).toContainText('Maipú → Rancagua')
  expect(tripsGets).toBeGreaterThanOrEqual(2)
})

test('si falla el chunk de una ruta, muestra error con Reintentar y recupera al recargar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  let failChunk = true
  await page.route('**/ExpensesScreen.tsx*', async (route) => {
    if (failChunk) {
      await route.abort('internetdisconnected')
      return
    }
    await route.continue()
  })
  await installClock(page)
  await page.goto('/')

  await page
    .getByRole('main')
    .getByRole('link', { name: 'Ver mis gastos', exact: true })
    .click()
  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(
    alert.getByRole('heading', { level: 1, name: 'No pudimos cargar la pantalla' }),
  ).toBeVisible()
  await expect(alert).toContainText(genericCopy)

  failChunk = false
  await alert.getByRole('button', { name: 'Reintentar', exact: true }).click()
  await expect(page).toHaveURL(/\/gastos$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Mis gastos' })).toBeVisible()
})
