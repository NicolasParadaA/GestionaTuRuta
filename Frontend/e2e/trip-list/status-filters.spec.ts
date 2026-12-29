import { expect, test, type Locator, type Page } from '../fixtures'
import { boxOf, mainRows, seedApiTripsWithExpenses, seedTrip } from '../support'

/**
 * «Mis fletes» pendiente: estado unificado por `finished` y filtros de la pantalla principal.
 *
 * El estado visible es `En borrador` si faltan origen, destino o producto y `En ruta` si el flete
 * está abierto con esos datos; la hora de llegada no completa un flete abierto. `Completado` es
 * exclusivo de los fletes terminados, que viven en «Fletes terminados» (`/fletes/terminados`).
 * Los chips de la pantalla principal son `Todos`, `En borrador` y `En ruta`: el filtro
 * `Completados` ya no existe.
 */

/** La fila que contiene el texto indicado (recorrido, estado o dato visible). */
const rowWith = (page: Page, text: string) => mainRows(page).filter({ hasText: text })

test('el estado se deriva de los campos y finished: En borrador, En ruta y Completado solo al terminar', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'borrador-sin-destino',
      origin: 'Maipú',
      product: 'ca-24 Asfalto',
    }),
    seedTrip({
      id: 'borrador-con-llegada',
      date: '2026-06-14',
      origin: 'Maipú',
      destination: 'Rancagua',
      arrival: '10:00',
    }),
    seedTrip({
      id: 'en-ruta',
      date: '2026-06-13',
      origin: 'Santiago',
      destination: 'Temuco',
      product: 'ca-24 Asfalto',
    }),
    seedTrip({
      id: 'abierto-con-llegada',
      date: '2026-06-12',
      origin: 'Valparaíso',
      destination: 'Santiago',
      product: 'Áridos',
      arrival: '12:00',
    }),
    seedTrip({
      id: 'terminado',
      date: '2026-06-11',
      deliveryDate: '2026-06-12',
      freightValue: 1000000,
      origin: 'Terminado',
      destination: 'Sur',
      product: 'Asfalto',
      arrival: '12:30',
      finished: true,
    }),
  ])
  await page.goto('/fletes')

  const draftWithoutDestination = rowWith(page, 'Maipú → Destino por completar')
  await expect(draftWithoutDestination).toContainText('Fecha por completar · Guía por completar')
  await expect(
    draftWithoutDestination.getByText('En borrador', { exact: true }),
  ).toBeVisible()
  await expect(draftWithoutDestination.getByText('Sin terminar', { exact: true })).toBeVisible()

  // Tener llegada no completa el flete si falta producto: sigue siendo borrador.
  const draftWithArrival = rowWith(page, 'Maipú → Rancagua')
  await expect(draftWithArrival.getByText('En borrador', { exact: true })).toBeVisible()

  const inRoute = rowWith(page, 'Santiago → Temuco')
  await expect(inRoute.getByText('En ruta', { exact: true })).toBeVisible()
  await expect(inRoute.getByText('Sin terminar', { exact: true })).toBeVisible()

  // Un flete abierto con llegada sigue En ruta, nunca Completado.
  const openWithArrival = rowWith(page, 'Valparaíso → Santiago')
  await expect(openWithArrival.getByText('En ruta', { exact: true })).toBeVisible()
  await expect(openWithArrival.getByText('Sin terminar', { exact: true })).toBeVisible()
  await expect(openWithArrival.getByText('Completado', { exact: true })).toHaveCount(0)

  // Los terminados no aparecen en la pantalla principal aunque tengan todos los datos.
  await expect(rowWith(page, 'Terminado → Sur')).toHaveCount(0)

  await page.goto('/fletes/terminados')
  const finished = rowWith(page, 'Terminado → Sur')
  await expect(finished).toHaveCount(1)
  await expect(finished.getByText('Completado', { exact: true })).toBeVisible()
  await expect(finished.getByText('Terminado', { exact: true })).toBeVisible()
  await expect(rowWith(page, 'Valparaíso → Santiago')).toHaveCount(0)
})

test('los chips filtran los fletes pendientes y ya no existe el chip Completados', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'borrador', date: '2026-06-15', origin: 'SoloBorrador' }),
    seedTrip({
      id: 'en-ruta',
      date: '2026-06-14',
      origin: 'SoloEnRuta',
      destination: 'Temuco',
      product: 'ca-24 Asfalto',
    }),
    seedTrip({
      id: 'terminado',
      date: '2026-06-12',
      deliveryDate: '2026-06-12',
      freightValue: 1000000,
      origin: 'SoloTerminado',
      destination: 'Santiago',
      product: 'Áridos',
      arrival: '12:00',
      finished: true,
    }),
  ])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  const rows = mainRows(page)
  const filters = page.getByRole('group', { name: 'Filtrar fletes' })
  await expect(rows).toHaveCount(2)
  await expect(rows.filter({ hasText: 'SoloTerminado' })).toHaveCount(0)
  await expect(filters).toBeVisible()
  await expect(filters.getByRole('button', { name: 'Completados', exact: true })).toHaveCount(0)

  const labels = ['Todos', 'En borrador', 'En ruta'] as const
  const chips = labels.map((label) =>
    filters.getByRole('button', { name: label, exact: true }),
  )
  const [allChip, draftChip, inRouteChip] = chips as [Locator, Locator, Locator]
  for (const [index, label] of labels.entries()) {
    const chip = chips[index]
    if (chip === undefined) throw new Error(`falta el chip ${label}`)
    await expect(chip, `chip «${label}» visible`).toBeVisible()
    const box = await boxOf(chip)
    expect(box.height, `chip «${label}» de 48 px`).toBeGreaterThanOrEqual(48)
  }

  await expect(allChip).toHaveAttribute('aria-pressed', 'true')
  await expect(allChip).toHaveClass(/bg-blue-600/)
  for (const chip of [draftChip, inRouteChip]) {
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

  await allChip.click()
  await expect(rows).toHaveCount(2)
  await expect(allChip).toHaveAttribute('aria-pressed', 'true')
})

test('un flete terminado sin datos aparece en Fletes terminados y no se duplica en los filtros pendientes', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'terminado-sin-datos',
      origin: 'TerminadoSinDatos',
      deliveryDate: '2026-12-02',
      freightValue: 1000000,
      finished: true,
    }),
    seedTrip({
      id: 'terminado-sin-llegada',
      origin: 'TerminadoSinLlegada',
      destination: 'Sur',
      product: 'Asfalto',
      deliveryDate: '2026-12-02',
      freightValue: 1000000,
      finished: true,
    }),
    seedTrip({
      id: 'abierto-en-ruta',
      origin: 'AbiertoEnRuta',
      destination: 'Sur',
      product: 'Asfalto',
    }),
  ])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  const rows = mainRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('AbiertoEnRuta')

  const filters = page.getByRole('group', { name: 'Filtrar fletes' })
  await filters.getByRole('button', { name: 'En ruta', exact: true }).click()
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('AbiertoEnRuta')
  await filters.getByRole('button', { name: 'En borrador', exact: true }).click()
  await expect(rows).toHaveCount(0)

  await page.goto('/fletes/terminados')
  await expect(mainRows(page)).toHaveCount(2)
  await expect(mainRows(page).filter({ hasText: 'TerminadoSinDatos' })).toHaveCount(1)
  await expect(mainRows(page).filter({ hasText: 'TerminadoSinLlegada' })).toHaveCount(1)
  await expect(mainRows(page).filter({ hasText: 'AbiertoEnRuta' })).toHaveCount(0)
  await expect(
    mainRows(page).filter({ hasText: 'TerminadoSinDatos' }).getByText('Completado', { exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('group', { name: 'Filtrar fletes' })).toHaveCount(0)
})

test('Fletes terminados sin fletes muestra su mensaje propio y ningún encabezado de sección', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'borrador', origin: 'SoloBorrador' }),
    seedTrip({
      id: 'en-ruta',
      date: '2026-06-14',
      origin: 'SoloEnRuta',
      destination: 'Temuco',
      product: 'ca-24 Asfalto',
    }),
  ])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes/terminados')

  await expect(mainRows(page)).toHaveCount(0)
  await expect(
    page.getByRole('main').getByText('No hay fletes terminados', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText('No hay fletes registrados', { exact: true }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: /^(Sin terminar|Terminados|Fecha por completar)$/ }),
  ).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Filtrar fletes' })).toHaveCount(0)
})

test('otros filtros sin coincidencias conservan el mensaje genérico', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'borrador', origin: 'SoloBorrador' }),
  ])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  await page
    .getByRole('group', { name: 'Filtrar fletes' })
    .getByRole('button', { name: 'En ruta', exact: true })
    .click()

  await expect(mainRows(page)).toHaveCount(0)
  const empty = page.getByRole('status')
  await expect(empty).toBeVisible()
  await expect(empty).toHaveText('No hay fletes que coincidan con este filtro.')
  await expect(
    page.getByRole('heading', { name: /^(Sin terminar|Terminados|Fecha por completar)$/ }),
  ).toHaveCount(0)
})

test('el estado vacío general de «Mis fletes» se conserva', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  await expect(mainRows(page)).toHaveCount(0)
  await expect(
    page
      .getByRole('main')
      .getByText('No hay fletes registrados', {
        exact: true,
      }),
  ).toBeVisible()
  await expect(page.getByText('0 registros', { exact: true })).toBeVisible()
})
