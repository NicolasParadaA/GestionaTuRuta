import { expect, test, type Page } from '../fixtures'
import {
  currentMonthDate,
  currentMonthName,
  installClock,
  mainRows,
  openCreateExpense,
  openEditExpense,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
  selectTripStep,
} from '../support'

/**
 * T1 (S1, S2, S3, S4, S5): la caché de TanStack Query reutiliza los datos frescos al navegar
 * entre pantallas sin repetir GET, y las mutaciones actualizan las listas compartidas para que
 * Inicio, Mis fletes, Mis gastos y el editor muestren el dato nuevo sin quedar con caché vieja.
 */

type ApiGetCounts = {
  trips: number
  trip: number
  expenses: number
}

/** Cuenta los GET de datos de la app durante la prueba. */
function trackApiGets(page: Page): ApiGetCounts {
  const counts: ApiGetCounts = { trips: 0, trip: 0, expenses: 0 }
  page.on('request', (request) => {
    if (request.method() !== 'GET') return
    const path = new URL(request.url()).pathname
    if (path === '/trips') counts.trips += 1
    else if (/^\/trips\/[^/]+$/.test(path)) counts.trip += 1
    else if (path === '/expenses') counts.expenses += 1
  })
  return counts
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Navegación principal' })
const homeAction = (page: Page, name: string) =>
  page.getByRole('main').getByRole('link', { name, exact: true })
const loadingText = (page: Page) => page.getByRole('status').filter({ hasText: 'Cargando' })

test('navegar Inicio → Mis fletes → Mis gastos → Inicio reutiliza la caché sin GET nuevos', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'flete-cache',
        date: currentMonthDate,
        origin: 'Maipú',
        destination: 'Rancagua',
        product: 'ca-24 Asfalto',
      }),
    ],
    [
      seedExpense({
        id: 'gasto-cache',
        tripId: 'flete-cache',
        date: currentMonthDate,
        concept: 'Peaje',
        amount: 4000,
        category: 'toll',
      }),
    ],
  )
  await installClock(page)
  const gets = trackApiGets(page)

  await page.goto('/')
  await expect(
    page.getByRole('main').getByText('1 flete · 0 en borrador', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText(`${currentMonthName} · $4.000`, { exact: true }),
  ).toBeVisible()
  expect(gets).toEqual({ trips: 1, trip: 0, expenses: 1 })

  await homeAction(page, 'Ver mis fletes').click()
  await expect(page).toHaveURL('/fletes')
  await expect(loadingText(page)).toHaveCount(0)
  await expect(page.getByRole('main').getByText('Maipú → Rancagua')).toBeVisible()
  expect(gets).toEqual({ trips: 1, trip: 0, expenses: 1 })

  await nav(page).getByRole('link', { name: 'Ver mis gastos' }).click()
  await expect(page).toHaveURL('/gastos')
  await expect(loadingText(page)).toHaveCount(0)
  await expect(mainRows(page).filter({ hasText: 'Peaje' })).toHaveCount(1)
  expect(gets).toEqual({ trips: 1, trip: 0, expenses: 1 })

  await nav(page).getByRole('link', { name: 'Menú inicio' }).click()
  await expect(page).toHaveURL('/')
  await expect(loadingText(page)).toHaveCount(0)
  await expect(
    page.getByRole('main').getByText('1 flete · 0 en borrador', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText(`${currentMonthName} · $4.000`, { exact: true }),
  ).toBeVisible()
  expect(gets).toEqual({ trips: 1, trip: 0, expenses: 1 })
})

test('volver a abrir un flete visitado renderiza su editor desde la caché sin GET de detalle', async ({
  page,
  request,
}) => {
  const tripId = 'flete-revisita-cache'
  await page.setViewportSize({ width: 1280, height: 800 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: tripId,
        date: currentMonthDate,
        origin: 'Maipú',
        destination: 'Rancagua',
        product: 'ca-24 Asfalto',
      }),
    ],
    [
      seedExpense({
        id: 'gasto-revisita-cache',
        tripId,
        date: currentMonthDate,
        concept: 'Peaje',
        amount: 4000,
        category: 'toll',
      }),
    ],
  )
  await installClock(page)
  const gets = trackApiGets(page)

  await page.goto('/')
  await expect(
    page.getByRole('main').getByText('1 flete · 0 en borrador', { exact: true }),
  ).toBeVisible()

  await homeAction(page, 'Ver mis fletes').click()
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(`/fletes/${tripId}/editar`)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  expect(gets).toEqual({ trips: 1, trip: 1, expenses: 1 })

  await page.getByRole('main').getByRole('button', { name: 'Volver atrás' }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(`/fletes/${tripId}/editar`)
  await expect(loadingText(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  expect(gets).toEqual({ trips: 1, trip: 1, expenses: 1 })
})

test('crear y editar un flete actualiza la caché de Inicio, Mis fletes y el editor', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await installClock(page)
  await page.goto('/')
  await expect(
    page.getByRole('main').getByText('0 fletes · 0 en borrador', { exact: true }),
  ).toBeVisible()

  await homeAction(page, 'Nuevo flete').click()
  await expect(page).toHaveURL('/fletes/nuevo')
  await page.getByLabel('Fecha', { exact: true }).fill(currentMonthDate)
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByLabel('Producto', { exact: true }).fill('ca-24 Asfalto')
  await page.getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')
  await expect(mainRows(page)).toHaveCount(1)
  await expect(mainRows(page).first()).toContainText('Maipú → Rancagua')

  await nav(page).getByRole('link', { name: 'Menú inicio' }).click()
  await expect(page).toHaveURL('/')
  await expect(
    page.getByRole('main').getByText('1 flete · 0 en borrador', { exact: true }),
  ).toBeVisible()

  await homeAction(page, 'Ver mis fletes').click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/[^/]+\/editar$/)
  await expect(loadingText(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await page.getByLabel('Destino', { exact: true }).fill('San Bernardo')
  await page.getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')
  await expect(mainRows(page)).toHaveCount(1)
  await expect(mainRows(page).first()).toContainText('Maipú → San Bernardo')

  await nav(page).getByRole('link', { name: 'Menú inicio' }).click()
  await expect(page).toHaveURL('/')
  await expect(
    page.getByRole('main').getByText('1 flete · 0 en borrador', { exact: true }),
  ).toBeVisible()
})

test('crear, editar y eliminar un gasto actualiza la caché de Mis gastos e Inicio', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'flete-gastos', date: currentMonthDate }),
  ])
  await page.goto('/')
  await expect(
    page.getByRole('main').getByText(`${currentMonthName} · $0`, { exact: true }),
  ).toBeVisible()

  await nav(page).getByRole('link', { name: 'Ver mis gastos' }).click()
  await expect(page).toHaveURL('/gastos')

  let dialog = await openCreateExpense(page)
  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill(currentMonthDate)
  await dialog.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Peajes' })
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')
  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeHidden()
  await expect(mainRows(page).filter({ hasText: 'Peaje' })).toHaveCount(1)

  await nav(page).getByRole('link', { name: 'Menú inicio' }).click()
  await expect(page).toHaveURL('/')
  await expect(
    page.getByRole('main').getByText(`${currentMonthName} · $4.000`, { exact: true }),
  ).toBeVisible()

  await nav(page).getByRole('link', { name: 'Ver mis gastos' }).click()
  await expect(page).toHaveURL('/gastos')
  dialog = await openEditExpense(page, 'Peajes')
  await dialog.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Otros' })
  await dialog
    .getByLabel('Descripción del gasto Otros', { exact: true })
    .fill('Detalle del gasto Otros')
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('5000')
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(dialog).toBeHidden()
  await expect(
    mainRows(page).filter({ hasText: 'Detalle del gasto Otros' }),
  ).toHaveCount(1)

  await nav(page).getByRole('link', { name: 'Menú inicio' }).click()
  await expect(page).toHaveURL('/')
  await expect(
    page.getByRole('main').getByText(`${currentMonthName} · $5.000`, { exact: true }),
  ).toBeVisible()

  await nav(page).getByRole('link', { name: 'Ver mis gastos' }).click()
  await expect(page).toHaveURL('/gastos')
  dialog = await openEditExpense(page, 'Detalle del gasto Otros')
  await dialog.getByRole('button', { name: 'Eliminar gasto' }).click()
  const confirmation = page.getByRole('dialog', { name: '¿Eliminar gasto «Otros»?' })
  await confirmation.getByRole('button', { name: 'Sí, eliminar gasto' }).click()
  await expect(confirmation).toBeHidden()
  await expect(mainRows(page)).toHaveCount(0)

  await nav(page).getByRole('link', { name: 'Menú inicio' }).click()
  await expect(page).toHaveURL('/')
  await expect(
    page.getByRole('main').getByText(`${currentMonthName} · $0`, { exact: true }),
  ).toBeVisible()
})

test('reemplazar los gastos de un flete actualiza la caché de Mis gastos e Inicio', async ({
  page,
  request,
}) => {
  const tripId = 'flete-gastos-cache'
  await page.setViewportSize({ width: 1280, height: 800 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: tripId,
        date: currentMonthDate,
        origin: 'Maipú',
        destination: 'Rancagua',
      }),
    ],
    [
      seedExpense({
        id: 'gasto-del-flete',
        tripId,
        date: currentMonthDate,
        concept: 'Peaje',
        amount: 4000,
        category: 'toll',
      }),
    ],
  )
  await installClock(page)
  await page.goto('/')
  await expect(
    page.getByRole('main').getByText(`${currentMonthName} · $4.000`, { exact: true }),
  ).toBeVisible()

  await homeAction(page, 'Ver mis fletes').click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(`/fletes/${tripId}/editar`)
  await selectTripStep(page, 'Gastos del flete')
  const expense = page.getByRole('group', { name: 'Gasto 1', exact: true })
  await expense.getByLabel('Categoría del gasto', { exact: true }).selectOption({ label: 'Repuestos' })
  await expense.getByLabel(/Monto del gasto/).fill('5500')
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  await nav(page).getByRole('link', { name: 'Ver mis gastos' }).click()
  await expect(page).toHaveURL('/gastos')
  const row = mainRows(page).filter({ hasText: 'Repuestos' })
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('$5.500')

  await nav(page).getByRole('link', { name: 'Menú inicio' }).click()
  await expect(page).toHaveURL('/')
  await expect(
    page.getByRole('main').getByText(`${currentMonthName} · $5.500`, { exact: true }),
  ).toBeVisible()
})
