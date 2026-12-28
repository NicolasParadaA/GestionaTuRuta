import { expect, test, type Locator, type Page } from '../fixtures'
import {
  expectMinTouchTarget,
  mainRows,
  openTripCard,
  seedApiTripsWithExpenses,
  seedTrip,
} from '../support'

/**
 * T8 / S11 — «Mis fletes»: todas las tarjetas parten contraídas, se abren y cierran con clic o
 * toque en la tarjeta, el Accordion nativo responde a teclado y los controles superiores
 * «Desplegar todo» / «Contraer todo» actúan sobre los fletes filtrados de ambas secciones y
 * páginas sin afectar el estado individual de cada tarjeta.
 */

const unfinishedSection = (page: Page) =>
  page.locator('section[aria-labelledby="trip-list-unfinished-title"]')

const finishedSection = (page: Page) =>
  page.locator('section[aria-labelledby="trip-list-finished-title"]')

const toggleOf = (row: Locator) =>
  row.getByRole('button', { name: 'Detalles del flete', exact: true })

const expandAllButton = (page: Page) =>
  page.getByRole('main').getByRole('button', { name: 'Desplegar todo', exact: true })

const collapseAllButton = (page: Page) =>
  page.getByRole('main').getByRole('button', { name: 'Contraer todo', exact: true })

const seedTwoTrips = async (
  page: Page,
  request: Parameters<typeof seedApiTripsWithExpenses>[1],
) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'abierto-interaccion',
      date: '2026-12-14',
      origin: 'Abierto',
      destination: 'Norte',
      product: 'Asfalto',
    }),
    seedTrip({
      id: 'terminado-interaccion',
      date: '2026-12-13',
      deliveryDate: '2026-12-14',
      freightValue: 1000000,
      origin: 'Terminado',
      destination: 'Sur',
      product: 'Asfalto',
      arrival: '12:00',
      finished: true,
    }),
  ])
}

const seedPagedTrips = async (
  page: Page,
  request: Parameters<typeof seedApiTripsWithExpenses>[1],
) => {
  const unfinished = Array.from({ length: 6 }, (_, index) =>
    seedTrip({
      id: `masivo-sin-terminar-${index + 1}`,
      date: `2026-12-0${6 - index}`,
      origin: `MasivoUno${index + 1}`,
      destination: 'Norte',
      product: 'Asfalto',
    }),
  )
  const finished = Array.from({ length: 5 }, (_, index) =>
    seedTrip({
      id: `masivo-terminado-${index + 1}`,
      date: `2026-11-0${5 - index}`,
      deliveryDate: '2026-11-06',
      freightValue: 1000000,
      origin: `MasivoFin${index + 1}`,
      destination: 'Sur',
      product: 'Asfalto',
      arrival: '12:00',
      finished: true,
    }),
  )
  await seedApiTripsWithExpenses(page, request, [...unfinished, ...finished])
}

test('todas las tarjetas de Mis fletes parten contraídas y la expansión no persiste al recargar', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedTwoTrips(page, request)
  await page.goto('/fletes')

  const rows = mainRows(page)
  await expect(rows).toHaveCount(2)
  for (const row of await rows.all()) {
    await expect(row.locator('article')).toHaveCount(1)
    await expect(toggleOf(row)).toHaveAttribute('aria-expanded', 'false')
    await expect(
      row.getByRole('link', { name: 'Seguir editando', exact: true }),
    ).toHaveCount(0)
    await expect(row.getByRole('button', { name: 'Eliminar', exact: true })).toHaveCount(0)
    await expect(row.getByText('Saldo', { exact: true })).toHaveCount(0)
  }
  await expect(rows.first()).toContainText('Abierto → Norte')
  await expect(rows.last()).toContainText('Terminado → Sur')

  const firstRow = rows.first()
  await toggleOf(firstRow).click()
  await expect(toggleOf(firstRow)).toHaveAttribute('aria-expanded', 'true')
  await expect(
    firstRow.getByRole('link', { name: 'Seguir editando', exact: true }),
  ).toBeVisible()

  await page.reload()
  await expect(mainRows(page)).toHaveCount(2)
  await expect(toggleOf(mainRows(page).first())).toHaveAttribute('aria-expanded', 'false')
})

test('el clic en la tarjeta abre y contrae el detalle en escritorio y en móvil', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedTwoTrips(page, request)
  await page.goto('/fletes')

  const row = mainRows(page).filter({ hasText: 'Abierto → Norte' })
  const article = row.locator('article')
  const toggle = toggleOf(row)
  const editLink = row.getByRole('link', { name: 'Seguir editando', exact: true })

  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await row.getByText('14-12-2026 · Guía por completar', { exact: true }).click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(editLink).toBeVisible()
  await row.getByText('14-12-2026 · Guía por completar', { exact: true }).click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(editLink).toHaveCount(0)

  await page.setViewportSize({ width: 390, height: 844 })
  await article.click({ position: { x: 4, y: 4 } })
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(editLink).toBeVisible()
  await article.click({ position: { x: 4, y: 4 } })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(editLink).toHaveCount(0)
})

test('Desplegar todo y Contraer todo actúan sobre ambas secciones y todas las páginas', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedPagedTrips(page, request)
  await page.goto('/fletes')

  const unfinished = unfinishedSection(page)
  const finished = finishedSection(page)
  const unfinishedPager = unfinished.getByRole('group', {
    name: 'Paginación de Sin terminar',
  })
  const finishedPager = finished.getByRole('group', {
    name: 'Paginación de Terminados',
  })
  const expandAll = expandAllButton(page)
  const collapseAll = collapseAllButton(page)

  await expect(expandAll).toBeVisible()
  await expect(collapseAll).toBeVisible()
  await expectMinTouchTarget(expandAll)
  await expectMinTouchTarget(collapseAll)

  for (const row of [
    ...(await unfinished.getByRole('listitem').all()),
    ...(await finished.getByRole('listitem').all()),
  ]) {
    await expect(toggleOf(row)).toHaveAttribute('aria-expanded', 'false')
  }

  await expandAll.click()
  for (const row of [
    ...(await unfinished.getByRole('listitem').all()),
    ...(await finished.getByRole('listitem').all()),
  ]) {
    await expect(toggleOf(row)).toHaveAttribute('aria-expanded', 'true')
  }

  await unfinishedPager.getByRole('button', { name: 'Página siguiente' }).click()
  const unfinishedPage2 = unfinished.getByRole('listitem')
  await expect(unfinishedPage2).toHaveCount(2)
  for (const row of await unfinishedPage2.all()) {
    await expect(toggleOf(row)).toHaveAttribute('aria-expanded', 'true')
  }

  await finishedPager.getByRole('button', { name: 'Página siguiente' }).click()
  const finishedPage2 = finished.getByRole('listitem')
  await expect(finishedPage2).toHaveCount(1)
  await expect(toggleOf(finishedPage2.first())).toHaveAttribute('aria-expanded', 'true')

  await collapseAll.click()
  for (const row of [
    ...(await unfinishedPage2.all()),
    ...(await finishedPage2.all()),
  ]) {
    await expect(toggleOf(row)).toHaveAttribute('aria-expanded', 'false')
  }

  await unfinishedPager.getByRole('button', { name: 'Página anterior' }).click()
  await finishedPager.getByRole('button', { name: 'Página anterior' }).click()
  for (const row of [
    ...(await unfinished.getByRole('listitem').all()),
    ...(await finished.getByRole('listitem').all()),
  ]) {
    await expect(toggleOf(row)).toHaveAttribute('aria-expanded', 'false')
  }

  await toggleOf(unfinished.getByRole('listitem').first()).click()
  await expect(toggleOf(unfinished.getByRole('listitem').first())).toHaveAttribute(
    'aria-expanded',
    'true',
  )
  await expect(toggleOf(unfinished.getByRole('listitem').nth(1))).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  await expect(toggleOf(finished.getByRole('listitem').first())).toHaveAttribute(
    'aria-expanded',
    'false',
  )
})

test('las acciones masivas solo afectan a los fletes filtrados y respetan el estado individual', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'masivo-borrador', origin: 'MasivoBorrador' }),
    seedTrip({
      id: 'masivo-ruta',
      date: '2026-12-13',
      origin: 'MasivoRuta',
      destination: 'Norte',
      product: 'Asfalto',
    }),
    seedTrip({
      id: 'masivo-terminado',
      date: '2026-12-12',
      deliveryDate: '2026-12-13',
      freightValue: 1000000,
      origin: 'MasivoTerminado',
      destination: 'Sur',
      product: 'Asfalto',
      arrival: '12:00',
      finished: true,
    }),
  ])
  await page.goto('/fletes')

  const filters = page.getByRole('group', { name: 'Filtrar fletes' })
  const draftRow = mainRows(page).filter({ hasText: 'MasivoBorrador' })
  const routeRow = mainRows(page).filter({ hasText: 'MasivoRuta' })
  const finishedRow = mainRows(page).filter({ hasText: 'MasivoTerminado' })
  const expandAll = expandAllButton(page)
  const collapseAll = collapseAllButton(page)

  await filters.getByRole('button', { name: 'Completados', exact: true }).click()
  await expect(finishedRow).toHaveCount(1)
  await expandAll.click()
  await expect(toggleOf(finishedRow)).toHaveAttribute('aria-expanded', 'true')

  await filters.getByRole('button', { name: 'Todos', exact: true }).click()
  await expect(draftRow).toHaveCount(1)
  await expect(routeRow).toHaveCount(1)
  await expect(toggleOf(finishedRow)).toHaveAttribute('aria-expanded', 'true')
  await expect(toggleOf(draftRow)).toHaveAttribute('aria-expanded', 'false')
  await expect(toggleOf(routeRow)).toHaveAttribute('aria-expanded', 'false')

  await filters.getByRole('button', { name: 'En ruta', exact: true }).click()
  await expect(routeRow).toHaveCount(1)
  await expandAll.click()
  await expect(toggleOf(routeRow)).toHaveAttribute('aria-expanded', 'true')

  await filters.getByRole('button', { name: 'Todos', exact: true }).click()
  await expect(toggleOf(finishedRow)).toHaveAttribute('aria-expanded', 'true')
  await expect(toggleOf(routeRow)).toHaveAttribute('aria-expanded', 'true')
  await expect(toggleOf(draftRow)).toHaveAttribute('aria-expanded', 'false')

  await filters.getByRole('button', { name: 'En ruta', exact: true }).click()
  await expect(routeRow).toHaveCount(1)
  await collapseAll.click()
  await filters.getByRole('button', { name: 'Todos', exact: true }).click()
  await expect(routeRow).toHaveCount(1)
  await expect(toggleOf(routeRow)).toHaveAttribute('aria-expanded', 'false')
  await expect(toggleOf(finishedRow)).toHaveAttribute('aria-expanded', 'true')
  await expect(toggleOf(draftRow)).toHaveAttribute('aria-expanded', 'false')

  await toggleOf(draftRow).click()
  await expect(toggleOf(draftRow)).toHaveAttribute('aria-expanded', 'true')
  await expect(toggleOf(finishedRow)).toHaveAttribute('aria-expanded', 'true')

  await collapseAll.click()
  await expect(toggleOf(draftRow)).toHaveAttribute('aria-expanded', 'false')
  await expect(toggleOf(routeRow)).toHaveAttribute('aria-expanded', 'false')
  await expect(toggleOf(finishedRow)).toHaveAttribute('aria-expanded', 'false')

  await toggleOf(routeRow).click()
  await expect(toggleOf(routeRow)).toHaveAttribute('aria-expanded', 'true')
  await expect(toggleOf(draftRow)).toHaveAttribute('aria-expanded', 'false')
  await expect(toggleOf(finishedRow)).toHaveAttribute('aria-expanded', 'false')
})

test('el Accordion nativo responde a Enter y Espacio, conserva article y enfoca con anillo visible', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedTwoTrips(page, request)
  await page.goto('/fletes')

  const row = mainRows(page).filter({ hasText: 'Abierto → Norte' })
  const article = row.locator('article')
  const toggle = toggleOf(row)
  const editLink = row.getByRole('link', { name: 'Seguir editando', exact: true })

  expect(await article.evaluate((element) => element.tagName)).toBe('ARTICLE')
  expect(await article.getAttribute('role')).toBeNull()
  expect(await article.getAttribute('tabindex')).toBeNull()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')

  await toggle.focus()
  await expect(toggle).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(editLink).toBeVisible()
  await page.keyboard.press('Space')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(editLink).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(toggle).toBeFocused()
  expect(await toggle.evaluate((element) => element.matches(':focus-visible'))).toBe(true)
  expect(await toggle.evaluate((element) => getComputedStyle(element).boxShadow)).not.toBe(
    'none',
  )
})

test('los clics en botones y enlaces internos no duplican el toggle ni interfieren con su acción', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedTwoTrips(page, request)
  await page.goto('/fletes')

  const row = mainRows(page).filter({ hasText: 'Abierto → Norte' })
  const article = row.locator('article')
  const toggle = toggleOf(row)

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await article.click({ position: { x: 4, y: 4 } })
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')

  await row.getByRole('button', { name: 'Eliminar', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '¿Eliminar este flete?' })
  await expect(dialog).toBeVisible()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')

  await row.getByRole('link', { name: 'Seguir editando', exact: true }).click()
  await expect(page).toHaveURL('/fletes/abierto-interaccion/editar')

  await page.goBack()
  await expect(page).toHaveURL('/fletes')
  const reopenedRow = mainRows(page).filter({ hasText: 'Abierto → Norte' })
  await openTripCard(reopenedRow)
  await reopenedRow.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL('/fletes/abierto-interaccion/editar')
})

test('sin fletes registrados no aparecen las acciones masivas', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  await expect(
    page.getByRole('main').getByText('No hay fletes registrados', { exact: true }),
  ).toBeVisible()
  await expect(expandAllButton(page)).toHaveCount(0)
  await expect(collapseAllButton(page)).toHaveCount(0)
})

test('las acciones masivas no aparecen al cargar, con error o con un filtro sin coincidencias', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'masivo-cargando',
      date: '2026-12-14',
      origin: 'MasivoCargando',
      destination: 'Norte',
      product: 'Asfalto',
    }),
  ])
  let releaseTrips = () => {}
  const tripsGate = new Promise<void>((resolve) => {
    releaseTrips = resolve
  })
  await page.route('**/trips', async (route) => {
    if (route.request().method() === 'GET' && route.request().url().endsWith('/trips')) {
      await tripsGate
    }
    await route.continue()
  })

  await page.goto('/fletes')
  await expect(page.getByRole('status').filter({ hasText: 'Cargando fletes' })).toBeVisible()
  await expect(expandAllButton(page)).toHaveCount(0)
  await expect(collapseAllButton(page)).toHaveCount(0)

  releaseTrips()
  await expect(mainRows(page)).toHaveCount(1)
  await expect(expandAllButton(page)).toBeVisible()
  await expect(collapseAllButton(page)).toBeVisible()

  const filters = page.getByRole('group', { name: 'Filtrar fletes' })
  await filters.getByRole('button', { name: 'Completados', exact: true }).click()
  await expect(page.getByRole('status')).toBeVisible()
  await expect(expandAllButton(page)).toHaveCount(0)
  await expect(collapseAllButton(page)).toHaveCount(0)

  await page.unroute('**/trips')
  await page.route('**/trips', async (route) => {
    if (route.request().method() === 'GET' && route.request().url().endsWith('/trips')) {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: { message: 'fallo simulado' } }),
      })
      return
    }
    await route.continue()
  })
  await page.reload()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(expandAllButton(page)).toHaveCount(0)
  await expect(collapseAllButton(page)).toHaveCount(0)
})
