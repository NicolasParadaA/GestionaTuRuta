import { expect, test, type Locator, type Page } from '../fixtures'
import {
  boxOf,
  expectMinTouchTarget,
  mainRows,
  openTripCard,
  seedApiTripsWithExpenses,
  seedTrip,
} from '../support'

// Sembrar 11 fletes (los terminados suman POST + PUT) contra el PostgreSQL remoto de E2E y
// recorrer ambas pantallas supera con holgura los 60 s cuando el pooler responde lento.
test.describe.configure({ timeout: 120_000 })

/**
 * T3 / S3 — «Mis fletes» y «Fletes terminados»: paginación de 4 cards por página, accordion y
 * divisores de PrimeReact.
 *
 * Cada pantalla tiene una sola sección: «Sin terminar» en `/fletes` y «Terminados» en
 * `/fletes/terminados`. Ambas muestran como máximo 4 `article` por página con su paginador,
 * reinician la página al cambiar filtro (solo en la pantalla principal), ajustan a una página
 * válida al reducirse la cantidad, conservan el Accordion nativo y muestran un `Divider` visible.
 */

const seedPagedTrips = async (
  page: Page,
  request: Parameters<typeof seedApiTripsWithExpenses>[1],
) => {
  const unfinished = Array.from({ length: 6 }, (_, index) =>
    seedTrip({
      id: `sin-terminar-${index + 1}`,
      date: `2026-12-0${6 - index}`,
      origin: `SinUno${index + 1}`,
      destination: 'Norte',
      product: 'Asfalto',
    }),
  )
  const finished = Array.from({ length: 5 }, (_, index) =>
    seedTrip({
      id: `terminado-${index + 1}`,
      date: `2026-11-0${5 - index}`,
      deliveryDate: '2026-11-06',
      freightValue: 1000000,
      origin: `FinUno${index + 1}`,
      destination: 'Sur',
      product: 'Asfalto',
      arrival: '12:00',
      finished: true,
    }),
  )
  await seedApiTripsWithExpenses(page, request, [...unfinished, ...finished])
}

const unfinishedSection = (page: Page) =>
  page.locator('section[aria-labelledby="trip-list-unfinished-title"]')

const finishedSection = (page: Page) =>
  page.locator('section[aria-labelledby="trip-list-finished-title"]')

const routeHeadings = ['SinUno1 → Norte', 'SinUno2 → Norte', 'SinUno3 → Norte', 'SinUno4 → Norte']
const finishedHeadings = ['FinUno1 → Sur', 'FinUno2 → Sur', 'FinUno3 → Sur', 'FinUno4 → Sur']

const routeLinks = (articles: Locator) =>
  articles.getByRole('link', { name: /^Abrir flete / })

test('al cerrar un flete solo sube el siguiente de su columna y en móvil se conserva el orden', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedPagedTrips(page, request)
  await page.goto('/fletes')
  const cards = unfinishedSection(page).locator('article')
  await expect(cards).toHaveCount(4)
  const positions = () =>
    cards.evaluateAll((items) => {
      const [a, b, c, d] = items.map((item) => {
        const { left, top, bottom } = item.getBoundingClientRect()
        return { x: left, y: top + window.scrollY, bottom: bottom + window.scrollY }
      })
      if (!a || !b || !c || !d) throw new Error('Se esperaban cuatro fletes visibles')
      return [a, b, c, d] as const
    })
  const [first, second, third, fourth] = await positions()
  expect(second.x).toBe(first.x)
  expect(third.x).toBeGreaterThan(first.x)
  expect(fourth.x).toBe(third.x)
  const toggle = cards.first().getByRole('button', { name: 'Detalles del flete' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  // PrimeReact expande el detalle con una transición de max-height: el enlace puede estar
  // visible mientras la card todavía mide lo mismo. Se espera el fin de la transición antes
  // de medir la geometría para no capturar un frame intermedio.
  await expect(cards.first().locator('.p-toggleable-content')).toHaveClass(
    /p-toggleable-content-enter-done/,
  )
  await expect(cards.first().getByRole('link', { name: 'Seguir editando' })).toBeVisible()
  const [openFirst, openSecond, openThird, openFourth] = await positions()
  expect(openFirst.bottom).toBeGreaterThan(first.bottom)
  expect(openSecond.y).toBeGreaterThan(second.y)
  expect([openThird, openFourth]).toEqual([third, fourth])
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(cards.first().getByRole('link', { name: 'Seguir editando' })).toHaveCount(0)
  await expect.poll(positions).toEqual([first, second, third, fourth])

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(routeLinks(cards)).toHaveText(routeHeadings)
  const mobile = await positions()
  let previous = mobile[0]
  for (const card of mobile.slice(1)) {
    expect(card.x).toBe(previous.x)
    expect(card.y).toBeGreaterThan(previous.bottom)
    previous = card
  }
})

test('al elegir otra página desde el paginador la pantalla vuelve al inicio', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 600 })
  await seedPagedTrips(page, request)
  await page.goto('/fletes')
  await expect(unfinishedSection(page).getByRole('listitem')).toHaveCount(4)

  const unfinishedPager = unfinishedSection(page).getByRole('group', {
    name: 'Paginación de Sin terminar',
  })
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)

  await unfinishedPager.getByRole('button', { name: 'Página 2', exact: true }).click()
  await expect(
    unfinishedSection(page).getByRole('button', { name: 'Página 2', exact: true }),
  ).toHaveAttribute('aria-current', 'true')
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
})

test('cada pantalla muestra como máximo 4 cards por página con su propio paginador', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedPagedTrips(page, request)
  await page.goto('/fletes')

  const unfinished = unfinishedSection(page)
  await expect(
    unfinished.getByRole('heading', { level: 2, name: 'Sin terminar', exact: true }),
  ).toBeVisible()
  await expect(finishedSection(page)).toHaveCount(0)
  await expect(unfinished.getByRole('listitem')).toHaveCount(4)
  await expect(unfinished.locator('article')).toHaveCount(4)
  await expect(routeLinks(unfinished.locator('article'))).toHaveText(routeHeadings)

  const unfinishedPager = unfinished.getByRole('group', {
    name: 'Paginación de Sin terminar',
  })
  await expect(unfinishedPager).toBeVisible()
  await expect(unfinishedPager).toHaveClass(/p-paginator/)
  await unfinishedPager.getByRole('button', { name: 'Página siguiente' }).click()
  await expect(unfinished.getByRole('listitem')).toHaveCount(2)
  await expect(routeLinks(unfinished.locator('article'))).toHaveText([
    'SinUno5 → Norte',
    'SinUno6 → Norte',
  ])
  await expect(unfinishedPager.getByRole('button', { name: 'Página 2' })).toHaveAttribute(
    'aria-current',
    'true',
  )

  await page.goto('/fletes/terminados')
  const finished = finishedSection(page)
  await expect(
    finished.getByRole('heading', { level: 2, name: 'Terminados', exact: true }),
  ).toBeVisible()
  await expect(unfinishedSection(page)).toHaveCount(0)
  await expect(finished.getByRole('listitem')).toHaveCount(4)
  await expect(finished.locator('article')).toHaveCount(4)
  await expect(routeLinks(finished.locator('article'))).toHaveText(finishedHeadings)

  const finishedPager = finished.getByRole('group', {
    name: 'Paginación de Terminados',
  })
  await expect(finishedPager).toBeVisible()
  await expect(finishedPager).toHaveClass(/p-paginator/)
  await finishedPager.getByRole('button', { name: 'Página siguiente' }).click()
  await expect(finished.getByRole('listitem')).toHaveCount(1)
  await expect(routeLinks(finished.locator('article'))).toHaveText(['FinUno5 → Sur'])
  await expect(finishedPager.getByRole('button', { name: 'Página 2' })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await finishedPager.getByRole('button', { name: 'Página anterior' }).click()
  await expect(finished.getByRole('listitem')).toHaveCount(4)
  await expect(routeLinks(finished.locator('article'))).toHaveText(finishedHeadings)
  await expect(finishedPager.getByRole('button', { name: 'Página 1' })).toHaveAttribute(
    'aria-current',
    'true',
  )
})

test('el filtro reinicia la página y al reducir la cantidad se ajusta a una página válida', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedPagedTrips(page, request)
  await page.goto('/fletes')

  const unfinished = unfinishedSection(page)
  const unfinishedPager = unfinished.getByRole('group', {
    name: 'Paginación de Sin terminar',
  })
  await expectMinTouchTarget(
    unfinishedPager.getByRole('button', { name: 'Página siguiente' }),
  )
  await expectMinTouchTarget(unfinishedPager.getByRole('button', { name: 'Página 1' }))
  await unfinishedPager.getByRole('button', { name: 'Página siguiente' }).click()
  await expect(routeLinks(unfinished.locator('article'))).toHaveText([
    'SinUno5 → Norte',
    'SinUno6 → Norte',
  ])

  // Todos los sin terminar están «En ruta»: el filtro conserva los 6 y vuelve a la página 1.
  const filters = page.getByRole('group', { name: 'Filtrar fletes' })
  await filters.getByRole('button', { name: 'En ruta', exact: true }).click()
  await expect(unfinished.getByRole('listitem')).toHaveCount(4)
  await expect(routeLinks(unfinished.locator('article'))).toHaveText(routeHeadings)
  await expect(unfinishedPager.getByRole('button', { name: 'Página 1' })).toHaveAttribute(
    'aria-current',
    'true',
  )

  // En la página 2, borrar un flete mantiene la página mientras sigue siendo válida.
  await unfinishedPager.getByRole('button', { name: 'Página siguiente' }).click()
  const rowToDelete = mainRows(page).filter({ hasText: 'SinUno5 → Norte' })
  await openTripCard(rowToDelete)
  await rowToDelete.getByRole('button', { name: 'Eliminar', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '¿Eliminar este flete?' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Sí, eliminar flete', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(routeLinks(unfinished.locator('article'))).toHaveText(['SinUno6 → Norte'])

  // Al quedar 4 fletes, la página 2 deja de existir y el paginador desaparece.
  const lastRow = mainRows(page).filter({ hasText: 'SinUno6 → Norte' })
  await openTripCard(lastRow)
  await lastRow.getByRole('button', { name: 'Eliminar', exact: true }).click()
  const lastDialog = page.getByRole('dialog', { name: '¿Eliminar este flete?' })
  await expect(lastDialog).toBeVisible()
  await lastDialog.getByRole('button', { name: 'Sí, eliminar flete', exact: true }).click()
  await expect(lastDialog).toBeHidden()
  await expect(routeLinks(unfinished.locator('article'))).toHaveText(routeHeadings)
  await expect(
    unfinished.getByRole('group', { name: 'Paginación de Sin terminar' }),
  ).toHaveCount(0)
})

test('las cards inician contraídas y se despliegan con el Accordion nativo de PrimeReact en ambas pantallas', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'acordeon-abierto',
      date: '2026-12-14',
      origin: 'AbiertoAcordeon',
      destination: 'Norte',
      product: 'Asfalto',
    }),
    seedTrip({
      id: 'acordeon-terminado',
      date: '2026-12-13',
      deliveryDate: '2026-12-14',
      freightValue: 1000000,
      origin: 'TerminadoAcordeon',
      destination: 'Sur',
      product: 'Asfalto',
      arrival: '12:00',
      finished: true,
    }),
  ])
  await page.goto('/fletes')

  const openRow = mainRows(page).filter({ hasText: 'AbiertoAcordeon → Norte' })
  const openToggle = openRow.getByRole('button', { name: 'Detalles del flete', exact: true })
  await expect(mainRows(page).filter({ hasText: 'TerminadoAcordeon → Sur' })).toHaveCount(0)
  await expect(openRow.locator('.p-accordion')).toHaveCount(1)
  await expect(openToggle).toHaveAttribute('aria-expanded', 'false')
  await expectMinTouchTarget(openToggle)

  // Por defecto las cards están contraídas: el detalle no está montado y el encabezado sigue visible.
  await expect(
    openRow.getByRole('link', { name: 'Seguir editando', exact: true }),
  ).toHaveCount(0)
  await expect(openRow.getByRole('link', { name: /^Abrir flete/ })).toBeVisible()

  await openToggle.click()
  await expect(openToggle).toHaveAttribute('aria-expanded', 'true')
  await expect(
    openRow.getByRole('link', { name: 'Seguir editando', exact: true }),
  ).toBeVisible()
  await openToggle.click()
  await expect(openToggle).toHaveAttribute('aria-expanded', 'false')
  await expect(
    openRow.getByRole('link', { name: 'Seguir editando', exact: true }),
  ).toHaveCount(0)

  await page.goto('/fletes/terminados')
  const finishedRow = mainRows(page).filter({ hasText: 'TerminadoAcordeon → Sur' })
  const finishedToggle = finishedRow.getByRole('button', {
    name: 'Detalles del flete',
    exact: true,
  })
  await expect(mainRows(page).filter({ hasText: 'AbiertoAcordeon → Norte' })).toHaveCount(0)
  await expect(finishedRow.locator('.p-accordion')).toHaveCount(1)
  await expect(finishedToggle).toHaveAttribute('aria-expanded', 'false')
  await expectMinTouchTarget(finishedToggle)
  await expect(finishedRow.getByRole('button', { name: 'Eliminar', exact: true })).toHaveCount(0)
  await expect(finishedRow.getByRole('link', { name: /^Abrir flete/ })).toBeVisible()
  await expect(
    finishedRow.getByRole('link', { name: 'Seguir editando', exact: true }),
  ).toHaveCount(0)

  await finishedToggle.click()
  await expect(finishedToggle).toHaveAttribute('aria-expanded', 'true')
  await expect(finishedRow.getByRole('button', { name: 'Eliminar', exact: true })).toBeVisible()
  await expect(finishedRow.getByRole('link', { name: /^Abrir flete/ })).toBeVisible()
  await expect(
    finishedRow.getByRole('link', { name: 'Seguir editando', exact: true }),
  ).toHaveCount(0)
  await finishedToggle.click()
  await expect(finishedToggle).toHaveAttribute('aria-expanded', 'false')
  await expect(finishedRow.getByRole('button', { name: 'Eliminar', exact: true })).toHaveCount(0)
})

test('ambas pantallas muestran un Divider de PrimeReact como separador visible', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'divisor-abierto',
      date: '2026-12-14',
      origin: 'AbiertoDivisor',
      destination: 'Norte',
      product: 'Asfalto',
    }),
    seedTrip({
      id: 'divisor-terminado',
      date: '2026-12-13',
      deliveryDate: '2026-12-14',
      freightValue: 1000000,
      origin: 'TerminadoDivisor',
      destination: 'Sur',
      product: 'Asfalto',
      arrival: '12:00',
      finished: true,
    }),
  ])
  await page.goto('/fletes')

  const openDivider = unfinishedSection(page).getByRole('separator')
  await expect(openDivider).toBeVisible()
  await expect(openDivider).toHaveClass(/p-divider/)
  await expect(openDivider).toHaveAttribute('aria-orientation', 'horizontal')
  const openBox = await boxOf(openDivider)
  expect(openBox.width).toBeGreaterThan(0)
  expect(openBox.height).toBeGreaterThan(0)

  await page.goto('/fletes/terminados')
  const finishedDivider = finishedSection(page).getByRole('separator')
  await expect(finishedDivider).toBeVisible()
  await expect(finishedDivider).toHaveClass(/p-divider/)
  await expect(finishedDivider).toHaveAttribute('aria-orientation', 'horizontal')
  const finishedBox = await boxOf(finishedDivider)
  expect(finishedBox.width).toBeGreaterThan(0)
  expect(finishedBox.height).toBeGreaterThan(0)
})

test('al abrir un flete desde la página 3 y volver con la flecha atrás, el paginador conserva la página 3', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(
    page,
    request,
    Array.from({ length: 9 }, (_, index) =>
      seedTrip({
        id: `pagina-${index + 1}`,
        date: `2026-12-0${9 - index}`,
        origin: `Pagina${index + 1}`,
        destination: 'Norte',
        product: 'Asfalto',
      }),
    ),
  )
  await page.goto('/fletes')

  const section = unfinishedSection(page)
  const pager = section.getByRole('group', { name: 'Paginación de Sin terminar' })
  await pager.getByRole('button', { name: 'Página 3', exact: true }).click()
  await expect(pager.getByRole('button', { name: 'Página 3', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await expect(routeLinks(section.locator('article'))).toHaveText(['Pagina9 → Norte'])

  await section.getByRole('link', { name: 'Abrir flete Pagina9 → Norte', exact: true }).click()
  await expect(page).toHaveURL('/fletes/pagina-9/editar')
  await page.getByRole('main').getByRole('button', { name: 'Volver atrás' }).click()

  await expect(page).toHaveURL('/fletes')
  const returnedSection = unfinishedSection(page)
  const returnedPager = returnedSection.getByRole('group', {
    name: 'Paginación de Sin terminar',
  })
  await expect(returnedPager.getByRole('button', { name: 'Página 3', exact: true })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await expect(routeLinks(returnedSection.locator('article'))).toHaveText(['Pagina9 → Norte'])
})
