import { expect, test, type Page } from '../fixtures'
import {
  boxOf,
  currentMonthDate,
  currentPeriodLower,
  expectMinTouchTarget,
  mainRows,
  openTripCard,
  seedApiTripsWithExpenses,
  seedTrip,
} from '../support'

/**
 * S2/S3 — pantalla principal de pendientes y pantalla separada de terminados.
 *
 * «Mis fletes» (`/fletes`) muestra solo fletes sin terminar, conserva los chips `Todos`,
 * `En borrador`, `En ruta` y ofrece el botón exacto «Ver fletes terminados» hacia
 * `/fletes/terminados`, donde viven los terminados con sus cards y acciones. El filtro
 * `Completados` ya no existe, los contadores de Inicio y de cada pantalla cuentan solo su ámbito y
 * la pantalla principal sigue siendo la puerta de acceso aunque todos los fletes estén terminados.
 */

const main = (page: Page) => page.getByRole('main')

const pendingTrip = seedTrip({
  id: 'pendiente-principal',
  date: currentMonthDate,
  origin: 'PendienteOrigen',
  destination: 'Norte',
  product: 'Asfalto',
})

const finishedTrip = seedTrip({
  id: 'terminado-pantalla',
  date: currentMonthDate,
  deliveryDate: currentMonthDate,
  freightValue: 1000000,
  origin: 'TerminadoOrigen',
  destination: 'Sur',
  product: 'Asfalto',
  arrival: '12:00',
  finished: true,
})

test('Mis fletes solo muestra pendientes, sin chip Completados, y Ver fletes terminados abre la pantalla separada', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'borrador-principal', date: currentMonthDate, origin: 'BorradorOrigen' }),
    pendingTrip,
    finishedTrip,
  ])
  await page.goto('/fletes')

  await expect(page.getByRole('heading', { level: 1, name: 'Mis fletes' })).toBeVisible()
  await expect(main(page).getByText('2 registros', { exact: true })).toBeVisible()
  await expect(mainRows(page)).toHaveCount(2)
  await expect(mainRows(page).filter({ hasText: 'TerminadoOrigen' })).toHaveCount(0)
  await expect(mainRows(page).filter({ hasText: 'PendienteOrigen' })).toHaveCount(1)
  await expect(mainRows(page).filter({ hasText: 'BorradorOrigen' })).toHaveCount(1)

  const filters = page.getByRole('group', { name: 'Filtrar fletes' })
  await expect(filters).toBeVisible()
  await expect(filters.getByRole('button')).toHaveCount(3)
  await expect(filters.getByRole('button', { name: 'Completados', exact: true })).toHaveCount(0)

  const finishedLink = main(page).getByRole('link', {
    name: 'Ver fletes terminados',
    exact: true,
  })
  await expect(finishedLink).toBeVisible()
  await expect(finishedLink).toHaveAttribute('href', '/fletes/terminados')
  await expectMinTouchTarget(finishedLink)
  const mobileFiltersBox = await boxOf(filters)
  const mobileLinkBox = await boxOf(finishedLink)
  expect(mobileLinkBox.x).toBeGreaterThanOrEqual(mobileFiltersBox.x - 1)
  expect(Math.abs(mobileLinkBox.x - mobileFiltersBox.x)).toBeLessThan(4)
  expect(mobileLinkBox.x + mobileLinkBox.width).toBeLessThanOrEqual(390)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    'la fila de filtros no desborda horizontalmente en móvil',
  ).toBe(true)

  await finishedLink.click()
  await expect(page).toHaveURL('/fletes/terminados')
  await expect(page.getByRole('heading', { level: 1, name: 'Fletes terminados' })).toBeVisible()
  await expect(mainRows(page)).toHaveCount(1)
  await expect(mainRows(page).filter({ hasText: 'TerminadoOrigen' })).toHaveCount(1)
  await expect(mainRows(page).filter({ hasText: 'PendienteOrigen' })).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Filtrar fletes' })).toHaveCount(0)
  await expect(
    main(page).getByRole('link', { name: 'Ver fletes terminados', exact: true }),
  ).toHaveCount(0)

  const finishedRow = mainRows(page).filter({ hasText: 'TerminadoOrigen → Sur' })
  await openTripCard(finishedRow)
  await expect(finishedRow.getByText('Completado', { exact: true })).toBeVisible()
  await expect(finishedRow.getByText('Terminado', { exact: true })).toBeVisible()
  await expect(finishedRow.getByRole('link', { name: 'Seguir editando', exact: true })).toHaveCount(0)
  await expect(finishedRow.getByRole('button', { name: 'Eliminar', exact: true })).toBeVisible()
  const openLink = finishedRow.getByRole('link', { name: /^Abrir flete/ })
  await expect(openLink).toHaveAttribute('href', '/fletes/terminado-pantalla/editar')

  await openLink.click()
  await expect(page).toHaveURL('/fletes/terminado-pantalla/editar')
  await expect(main(page).getByText('Completado', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Terminado', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Origen', { exact: true })).toBeDisabled()
  await expect(main(page).getByRole('button', { name: 'Reabrir flete', exact: true })).toBeVisible()

  await main(page).getByRole('button', { name: 'Volver atrás' }).click()
  await expect(page).toHaveURL('/fletes/terminados')
  await main(page).getByRole('button', { name: 'Volver atrás' }).click()
  await expect(page).toHaveURL('/fletes')
})

test('en escritorio Ver fletes terminados queda alineado a la izquierda y en la misma fila que los chips', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [pendingTrip, finishedTrip])
  await page.goto('/fletes')

  const heading = page.getByRole('heading', { level: 1, name: 'Mis fletes' })
  await expect(heading).toBeVisible()
  const filters = page.getByRole('group', { name: 'Filtrar fletes' })
  const chips = filters.getByRole('button')
  const finishedLink = filters.getByRole('link', {
    name: 'Ver fletes terminados',
    exact: true,
  })
  await expect(chips).toHaveCount(3)
  await expect(finishedLink).toBeVisible()

  const headingBox = await boxOf(heading)
  const filtersBox = await boxOf(filters)
  const linkBox = await boxOf(finishedLink)
  const chipBoxes = await Promise.all(
    [0, 1, 2].map((index) => boxOf(chips.nth(index))),
  )
  for (const chipBox of chipBoxes) {
    expect(
      Math.abs(chipBox.y - linkBox.y),
      'el botón comparte la fila horizontal de los chips',
    ).toBeLessThan(8)
  }
  expect(linkBox.x).toBeGreaterThan(
    (chipBoxes[2]?.x ?? 0) + (chipBoxes[2]?.width ?? 0) - 1,
  )
  expect(Math.abs(filtersBox.x - headingBox.x)).toBeLessThan(4)
  expect(linkBox.x, 'el botón no se empuja al borde derecho').toBeLessThan(720)
  expect(1440 - (linkBox.x + linkBox.width)).toBeGreaterThan(200)
})

test('con todos los fletes terminados, Mis fletes muestra su vacío propio y sigue permitiendo abrir Fletes terminados', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [finishedTrip])
  await page.goto('/fletes')

  await expect(main(page).getByText('0 registros', { exact: true })).toBeVisible()
  await expect(mainRows(page)).toHaveCount(0)
  await expect(main(page).getByText('No hay fletes sin terminar', { exact: true })).toBeVisible()
  await expect(main(page).getByText('No hay fletes registrados', { exact: true })).toHaveCount(0)
  const finishedLink = main(page).getByRole('link', {
    name: 'Ver fletes terminados',
    exact: true,
  })
  await expect(finishedLink).toBeVisible()
  await expectMinTouchTarget(finishedLink)
  await finishedLink.click()
  await expect(page).toHaveURL('/fletes/terminados')
  await expect(mainRows(page).filter({ hasText: 'TerminadoOrigen → Sur' })).toHaveCount(1)
})

test('Inicio y cada pantalla cuentan solo su ámbito: pendientes en Mis fletes y terminados en Fletes terminados', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [pendingTrip, finishedTrip])
  await page.goto('/')

  await expect(main(page).getByText('1 flete · 0 en borrador', { exact: true })).toBeVisible()
  await expect(main(page).getByText('2 fletes · 0 en borrador', { exact: true })).toHaveCount(0)

  await main(page).getByRole('link', { name: 'Ver mis fletes', exact: true }).click()
  await expect(page).toHaveURL('/fletes')
  await expect(
    main(page).getByText(`1 flete registrado en ${currentPeriodLower}.`, { exact: true }),
  ).toBeVisible()
  await expect(mainRows(page).filter({ hasText: 'PendienteOrigen' })).toHaveCount(1)
  await expect(mainRows(page).filter({ hasText: 'TerminadoOrigen' })).toHaveCount(0)

  await main(page).getByRole('link', { name: 'Ver fletes terminados', exact: true }).click()
  await expect(page).toHaveURL('/fletes/terminados')
  await expect(
    main(page).getByText(`1 flete registrado en ${currentPeriodLower}.`, { exact: true }),
  ).toBeVisible()
  await expect(mainRows(page).filter({ hasText: 'TerminadoOrigen' })).toHaveCount(1)
  await expect(mainRows(page).filter({ hasText: 'PendienteOrigen' })).toHaveCount(0)
})

test('en escritorio Fletes terminados muestra Volver atrás de 48 px, respeta el historial y /fletes lo oculta', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [finishedTrip])

  await page.goto('/fletes/terminados')
  await expect(page.getByRole('heading', { level: 1, name: 'Fletes terminados' })).toBeVisible()
  const directBack = main(page).getByRole('button', { name: 'Volver atrás', exact: true })
  await expect(directBack).toBeVisible()
  await expectMinTouchTarget(directBack)
  await directBack.click()
  await expect(page).toHaveURL('/fletes')
  await expect(page.getByRole('button', { name: 'Volver atrás' })).toBeHidden()

  await page.goto('/gastos')
  await page
    .getByRole('banner')
    .getByRole('link', { name: 'Ver mis fletes', exact: true })
    .click()
  await expect(page).toHaveURL('/fletes')
  await expect(page.getByRole('button', { name: 'Volver atrás' })).toBeHidden()
  await main(page).getByRole('link', { name: 'Ver fletes terminados', exact: true }).click()
  await expect(page).toHaveURL('/fletes/terminados')
  const historyBack = main(page).getByRole('button', { name: 'Volver atrás', exact: true })
  await expect(historyBack).toBeVisible()
  await expectMinTouchTarget(historyBack)
  await historyBack.click()
  await expect(page).toHaveURL('/fletes')
  await page.goBack()
  await expect(page).toHaveURL('/gastos')
})

test('abriendo /fletes/terminados directo, Volver atrás usa Mis fletes como respaldo', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [finishedTrip])
  await page.goto('/fletes/terminados')
  await expect(page.getByRole('heading', { level: 1, name: 'Fletes terminados' })).toBeVisible()

  await main(page).getByRole('button', { name: 'Volver atrás' }).click()
  await expect(page).toHaveURL('/fletes')
})

test('abriendo el editor de un flete terminado directo, Volver atrás usa Fletes terminados como respaldo', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [finishedTrip])
  await page.goto('/fletes/terminado-pantalla/editar')
  await expect(main(page).getByText('Terminado', { exact: true })).toBeVisible()

  await main(page).getByRole('button', { name: 'Volver atrás' }).click()
  await expect(page).toHaveURL('/fletes/terminados')
})
