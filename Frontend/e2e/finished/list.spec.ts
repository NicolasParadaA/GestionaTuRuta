import { expect, test, type Page } from '../fixtures'
import { boxOf, mainRows, openTripCard, seedApiTripsWithExpenses, seedTrip } from '../support'

/**
 * S3 — indicadores de terminado en «Mis fletes» y «Seguir editando» para todo flete sin terminar.
 *
 * El indicador no es solo color: muestra «Sin terminar» en rojo y «Terminado» en verde. El enlace
 * «Seguir editando» aparece en los tres estados derivados mientras el flete siga sin terminar y
 * desaparece al terminarlo, conservando el enlace del título para abrirlo en solo lectura.
 */

const rowWith = (page: Page, text: string) => mainRows(page).filter({ hasText: text })

test('Mis fletes muestra rojo sin terminar y verde terminado, con Seguir editando en todo flete sin terminar', async ({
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
      id: 'completado',
      date: '2026-12-11',
      origin: 'Completado',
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
    { id: 'completado', route: 'Completado → Sur' },
  ] as const

  for (const { id, route } of unfinished) {
    const row = rowWith(page, route)
    await openTripCard(row)
    const indicator = row.getByText('Sin terminar', { exact: true })
    await expect(indicator).toBeVisible()
    await expect(indicator.locator('..')).toHaveClass(/text-red-700/)
    await expect(indicator.locator('..').locator('span').first()).toHaveClass(/bg-red-600/)

    const edit = row.getByRole('link', { name: 'Seguir editando', exact: true })
    await expect(edit).toBeVisible()
    await expect(edit).toHaveAttribute('href', `/fletes/${id}/editar`)
    const editBox = await boxOf(edit)
    expect(editBox.height, 'Seguir editando conserva 48 px').toBeGreaterThanOrEqual(48)
  }

  const finishedRow = rowWith(page, 'Terminado → Sur')
  await openTripCard(finishedRow)
  const finishedIndicator = finishedRow.getByText('Terminado', { exact: true })
  await expect(finishedIndicator).toBeVisible()
  await expect(finishedIndicator.locator('..')).toHaveClass(/text-green-700/)
  await expect(finishedIndicator.locator('..').locator('span').first()).toHaveClass(/bg-green-600/)
  await expect(finishedRow.getByRole('link', { name: 'Seguir editando', exact: true })).toHaveCount(0)
  const open = finishedRow.getByRole('link', { name: /^Abrir flete/ })
  await expect(open).toBeVisible()
  await expect(open).toHaveAttribute('href', '/fletes/terminado/editar')
})

test('Mis fletes separa Sin terminar arriba y Terminados al final con orden por fecha en cada grupo', async ({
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
  const finished = page.locator('section[aria-labelledby="trip-list-finished-title"]')
  await expect(
    unfinished.getByRole('heading', { level: 2, name: 'Sin terminar', exact: true }),
  ).toBeVisible()
  await expect(
    finished.getByRole('heading', { level: 2, name: 'Terminados', exact: true }),
  ).toBeVisible()

  await expect(
    unfinished.locator('article').getByRole('link', { name: /^Abrir flete / }),
  ).toHaveText(['SinTerminarReciente → Norte', 'SinTerminarAntiguo → Norte'])
  await expect(
    finished.locator('article').getByRole('link', { name: /^Abrir flete / }),
  ).toHaveText(['TerminadoReciente → Sur', 'TerminadoAntiguo → Sur'])

  const [unfinishedBox, finishedBox] = await Promise.all([
    unfinished.boundingBox(),
    finished.boundingBox(),
  ])
  expect(unfinishedBox?.y).toBeLessThan(finishedBox?.y ?? 0)
})
