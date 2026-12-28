import { expect, test, type Locator, type Page } from '../fixtures'
import { boxOf, mainRows, seedApiTripsWithExpenses, seedTrip } from '../support'

/**
 * T3 — «Mis fletes» del rediseño Penpot/Stitch: estado derivado y filtros.
 *
 * Cubre el estado derivado del contenido (En borrador, En ruta, Completado), los cuatro chips con
 * su `aria-pressed`, el estado vacío de un filtro sin coincidencias y el estado vacío general.
 */

/** La fila que contiene el texto indicado (recorrido, estado o dato visible). */
const rowWith = (page: Page, text: string) => mainRows(page).filter({ hasText: text })

test('el estado del flete se deriva del contenido: En borrador, En ruta y Completado', async ({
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

test('los cuatro chips filtran los fletes y marcan aria-pressed', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [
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
      deliveryDate: '2026-06-12',
      freightValue: 1000000,
      finished: true,
    }),
  ])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  const rows = mainRows(page)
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

test('un flete marcado Terminado aparece en Completados aunque le falten datos', async ({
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

  const filters = page.getByRole('group', { name: 'Filtrar fletes' })
  await filters.getByRole('button', { name: 'Completados', exact: true }).click()
  const rows = mainRows(page)
  await expect(rows).toHaveCount(2)
  await expect(rows.filter({ hasText: 'TerminadoSinDatos' })).toHaveCount(1)
  await expect(rows.filter({ hasText: 'TerminadoSinLlegada' })).toHaveCount(1)
  await expect(rows.filter({ hasText: 'AbiertoEnRuta' })).toHaveCount(0)

  // Los terminados no se duplican en los filtros de estados abiertos.
  await filters.getByRole('button', { name: 'En ruta', exact: true }).click()
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('AbiertoEnRuta')
  await filters.getByRole('button', { name: 'En borrador', exact: true }).click()
  await expect(rows).toHaveCount(0)
})

test('Completados oculta Sin terminar y muestra solo fletes Terminados', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'completado-abierto',
      date: '2026-12-10',
      origin: 'AbiertoCompletado',
      destination: 'Norte',
      product: 'Asfalto',
      arrival: '12:00',
    }),
    seedTrip({
      id: 'terminado-real',
      date: '2026-12-09',
      deliveryDate: '2026-12-10',
      freightValue: 1000000,
      origin: 'TerminadoReal',
      destination: 'Sur',
      product: 'Asfalto',
      arrival: '12:00',
      finished: true,
    }),
  ])
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/fletes')

  await page
    .getByRole('group', { name: 'Filtrar fletes' })
    .getByRole('button', { name: 'Completados', exact: true })
    .click()

  await expect(
    page.getByRole('heading', { name: 'Sin terminar', exact: true }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: 'Terminados', exact: true }),
  ).toBeVisible()
  await expect(mainRows(page)).toHaveCount(1)
  await expect(mainRows(page).first()).toContainText('TerminadoReal')
})

test('Completados sin coincidencias muestra el mensaje exacto y ningún encabezado de grupo', async ({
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
  await page.goto('/fletes')

  await expect(mainRows(page)).toHaveCount(2)
  await page
    .getByRole('group', { name: 'Filtrar fletes' })
    .getByRole('button', { name: 'Completados', exact: true })
    .click()

  await expect(mainRows(page)).toHaveCount(0)
  const empty = page.getByRole('status')
  await expect(empty).toBeVisible()
  await expect(empty).toHaveText('No hay fletes completados')
  await expect(page.getByText('No hay fletes registrados', { exact: true })).toHaveCount(0)
  await expect(
    page.getByRole('heading', { name: /^(Sin terminar|Terminados|Fecha por completar)$/ }),
  ).toHaveCount(0)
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
