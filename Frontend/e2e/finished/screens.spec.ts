import { expect, test, type Page } from '../fixtures'
import {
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
