import { expect, test, type Page } from '../fixtures'
import { boxOf, mainRows, openTripCard, seedApiTripsWithExpenses, seedTrip } from '../support'

/**
 * S3 — indicadores de terminado en «Mis fletes» (pendientes) y «Fletes terminados», y «Seguir
 * editando» para todo flete sin terminar.
 *
 * El indicador no es solo color: muestra «Sin terminar» en rojo y «Terminado» en verde. El enlace
 * «Seguir editando» aparece en los tres estados derivados mientras el flete siga sin terminar y
 * desaparece al terminarlo, conservando el enlace del título para abrirlo en solo lectura.
 */

const rowWith = (page: Page, text: string) => mainRows(page).filter({ hasText: text })

test('Mis fletes muestra rojo sin terminar en pendientes y Fletes terminados muestra verde terminado sin Seguir editando', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'borrador', origin: 'Borrador' }),
    seedTrip({
      id: 'en-ruta',
      date: '2026-12-12',
      origin: 'EnRuta',
      destination: 'Sur',
      product: 'Asfalto',
    }),
    seedTrip({
      id: 'abierto-llegada',
      date: '2026-12-11',
      origin: 'AbiertoConLlegada',
      destination: 'Sur',
      product: 'Asfalto',
      arrival: '12:00',
    }),
    seedTrip({
      id: 'terminado',
      date: '2026-12-10',
      deliveryDate: '2026-12-11',
      freightValue: 1000000,
      origin: 'Terminado',
      destination: 'Sur',
      product: 'Asfalto',
      arrival: '12:00',
      finished: true,
    }),
  ])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  const unfinished = [
    { id: 'borrador', route: 'Borrador → Destino por completar' },
    { id: 'en-ruta', route: 'EnRuta → Sur' },
    { id: 'abierto-llegada', route: 'AbiertoConLlegada → Sur' },
  ] as const

  for (const { id, route } of unfinished) {
    const row = rowWith(page, route)
    await openTripCard(row)
    const indicator = row.getByText('Sin terminar', { exact: true })
    await expect(indicator).toBeVisible()
    await expect(indicator.locator('..')).toHaveClass(/text-red-700/)
    await expect(indicator.locator('..').locator('span').first()).toHaveClass(/bg-red-600/)
    await expect(row.getByText('Completado', { exact: true })).toHaveCount(0)

    const edit = row.getByRole('link', { name: 'Seguir editando', exact: true })
    await expect(edit).toBeVisible()
    await expect(edit).toHaveAttribute('href', `/fletes/${id}/editar`)
    const editBox = await boxOf(edit)
    expect(editBox.height, 'Seguir editando conserva 48 px').toBeGreaterThanOrEqual(48)
  }
  await expect(rowWith(page, 'Terminado → Sur')).toHaveCount(0)

  await page
    .getByRole('link', { name: 'Ver fletes terminados', exact: true })
    .click()
  await expect(page).toHaveURL('/fletes/terminados')

  const finishedRow = rowWith(page, 'Terminado → Sur')
  await expect(finishedRow).toHaveCount(1)
  await openTripCard(finishedRow)
  const finishedIndicator = finishedRow.getByText('Terminado', { exact: true })
  await expect(finishedIndicator).toBeVisible()
  await expect(finishedIndicator.locator('..')).toHaveClass(/text-green-700/)
  await expect(finishedIndicator.locator('..').locator('span').first()).toHaveClass(/bg-green-600/)
  await expect(finishedRow.getByText('Completado', { exact: true })).toBeVisible()
  await expect(finishedRow.getByRole('link', { name: 'Seguir editando', exact: true })).toHaveCount(0)
  const open = finishedRow.getByRole('link', { name: /^Abrir flete/ })
  await expect(open).toBeVisible()
  await expect(open).toHaveAttribute('href', '/fletes/terminado/editar')
  await expect(rowWith(page, 'AbiertoConLlegada → Sur')).toHaveCount(0)
})

test('cada pantalla ordena por fecha de más reciente a más antigua y separa pendientes de terminados', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'terminado-reciente',
      date: '2026-12-15',
      deliveryDate: '2026-12-16',
      freightValue: 1000000,
      origin: 'TerminadoReciente',
      destination: 'Sur',
      product: 'Asfalto',
      arrival: '12:00',
      finished: true,
    }),
    seedTrip({
      id: 'sin-terminar-antiguo',
      date: '2026-11-01',
      origin: 'SinTerminarAntiguo',
      destination: 'Norte',
      product: 'Asfalto',
    }),
    seedTrip({
      id: 'terminado-antiguo',
      date: '2026-10-01',
      deliveryDate: '2026-10-02',
      freightValue: 1000000,
      origin: 'TerminadoAntiguo',
      destination: 'Sur',
      product: 'Asfalto',
      arrival: '12:00',
      finished: true,
    }),
    seedTrip({
      id: 'sin-terminar-reciente',
      date: '2026-12-01',
      origin: 'SinTerminarReciente',
      destination: 'Norte',
      product: 'Asfalto',
    }),
  ])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  const unfinished = page.locator('section[aria-labelledby="trip-list-unfinished-title"]')
  await expect(
    unfinished.getByRole('heading', { level: 2, name: 'Sin terminar', exact: true }),
  ).toBeVisible()
  await expect(page.locator('section[aria-labelledby="trip-list-finished-title"]')).toHaveCount(0)
  await expect(
    unfinished.locator('article').getByRole('link', { name: /^Abrir flete / }),
  ).toHaveText(['SinTerminarReciente → Norte', 'SinTerminarAntiguo → Norte'])

  await page.goto('/fletes/terminados')

  const finished = page.locator('section[aria-labelledby="trip-list-finished-title"]')
  await expect(
    finished.getByRole('heading', { level: 2, name: 'Terminados', exact: true }),
  ).toBeVisible()
  await expect(page.locator('section[aria-labelledby="trip-list-unfinished-title"]')).toHaveCount(0)
  await expect(
    finished.locator('article').getByRole('link', { name: /^Abrir flete / }),
  ).toHaveText(['TerminadoReciente → Sur', 'TerminadoAntiguo → Sur'])
})
