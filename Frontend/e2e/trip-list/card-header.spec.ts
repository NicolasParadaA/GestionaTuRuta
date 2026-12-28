import { expect, test, type Locator, type Page } from '../fixtures'
import { boxOf, mainRows, seedApiTripsWithExpenses, seedTrip } from '../support'

/**
 * T10 / S13 — «Mis fletes»: la fecha y la guía encabezan la card y el recorrido queda debajo
 * como enlace más pequeño.
 *
 * Cubre escritorio (1440) y móvil (390): el `h2` de la card muestra la fecha y la guía exactas
 * con mayor tamaño y peso que el `h3` del recorrido; el enlace «Abrir flete ...» se conserva,
 * los placeholders de fecha/guía/recorrido no cambian y un recorrido largo envuelve sin
 * desborde horizontal manteniendo el objetivo táctil de 48 px.
 */

const LONG_ORIGIN = 'OrigenMuyLargoSinEspacios'.repeat(4)
const LONG_DESTINATION = 'DestinoMuyLargoSinEspacios'.repeat(4)

const VIEWPORTS = [
  { name: 'escritorio', width: 1440, height: 900 },
  { name: 'móvil', width: 390, height: 844 },
] as const

const rowForRoute = (page: Page, route: string): Locator =>
  mainRows(page).filter({
    has: page.getByRole('link', { name: `Abrir flete ${route}`, exact: true }),
  })

const fontOf = (locator: Locator) =>
  locator.evaluate((element) => {
    const style = window.getComputedStyle(element)
    return {
      fontSize: Number.parseFloat(style.fontSize),
      fontWeight: Number(style.fontWeight),
    }
  })

for (const viewport of VIEWPORTS) {
  test(`en ${viewport.name} la fecha y la guía encabezan la card por sobre el recorrido`, async ({
    page,
    request,
  }) => {
    const longRoute = `${LONG_ORIGIN} → ${LONG_DESTINATION}`
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await seedApiTripsWithExpenses(page, request, [
      seedTrip({
        id: 'encabezado',
        date: '2026-12-14',
        guide: 'GUIA-000123',
        origin: 'Maipú',
        destination: 'Temuco',
        product: 'Asfalto',
      }),
      seedTrip({
        id: 'encabezado-largo',
        date: '2026-12-13',
        guide: 'GUIA-000456',
        origin: LONG_ORIGIN,
        destination: LONG_DESTINATION,
        product: 'Asfalto',
      }),
      seedTrip({
        id: 'encabezado-placeholder',
        date: '',
        guide: '',
        origin: '',
        destination: '',
      }),
    ])
    await page.goto('/fletes')

    const completeRow = rowForRoute(page, 'Maipú → Temuco')
    const metaHeading = completeRow.getByRole('heading', {
      level: 2,
      name: '14-12-2026 · Guía GUIA-000123',
      exact: true,
    })
    await expect(metaHeading).toBeVisible()

    const routeHeading = completeRow.getByRole('heading', { level: 3 })
    await expect(routeHeading).toHaveText('Maipú → Temuco')
    const routeLink = routeHeading.getByRole('link', {
      name: 'Abrir flete Maipú → Temuco',
      exact: true,
    })
    await expect(routeLink).toBeVisible()
    await expect(routeLink).toHaveAttribute('href', '/fletes/encabezado/editar')

    const [metaBox, routeBox] = await Promise.all([
      boxOf(metaHeading),
      boxOf(routeHeading),
    ])
    expect(routeBox.y).toBeGreaterThanOrEqual(metaBox.y + metaBox.height - 1)

    const [metaFont, routeFont] = await Promise.all([
      fontOf(metaHeading),
      fontOf(routeHeading),
    ])
    expect(metaFont.fontSize).toBeGreaterThan(routeFont.fontSize)
    expect(metaFont.fontWeight).toBeGreaterThan(routeFont.fontWeight)

    const placeholderRoute = 'Origen por completar → Destino por completar'
    const placeholderRow = rowForRoute(page, placeholderRoute)
    await expect(
      placeholderRow.getByRole('heading', {
        level: 2,
        name: 'Fecha por completar · Guía por completar',
        exact: true,
      }),
    ).toBeVisible()
    await expect(placeholderRow.getByRole('heading', { level: 3 })).toHaveText(
      placeholderRoute,
    )
    await expect(
      placeholderRow.getByRole('link', {
        name: `Abrir flete ${placeholderRoute}`,
        exact: true,
      }),
    ).toBeVisible()

    const longRow = rowForRoute(page, longRoute)
    await expect(
      longRow.getByRole('heading', {
        level: 2,
        name: '13-12-2026 · Guía GUIA-000456',
        exact: true,
      }),
    ).toBeVisible()
    const longLink = longRow.getByRole('link', {
      name: `Abrir flete ${longRoute}`,
      exact: true,
    })
    await expect(longLink).toBeVisible()
    const longLinkBox = await boxOf(longLink)
    expect(longLinkBox.height).toBeGreaterThanOrEqual(48)
    if (viewport.width === 390) {
      expect(longLinkBox.height).toBeGreaterThan(48)
    }

    const overflow = await page.evaluate(() => ({
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
    }))
    expect(overflow.documentWidth).toBeLessThanOrEqual(overflow.viewportWidth)
    const articleOverflow = await longRow.locator('article').evaluate((article) => ({
      scrollWidth: article.scrollWidth,
      clientWidth: article.clientWidth,
    }))
    expect(articleOverflow.scrollWidth).toBeLessThanOrEqual(articleOverflow.clientWidth)
  })
}
