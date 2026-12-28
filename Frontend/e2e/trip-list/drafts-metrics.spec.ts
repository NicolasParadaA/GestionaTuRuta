import { expect, test, type Page } from '../fixtures'
import {
  boxOf,
  currentMonthDate,
  currentPeriodLower,
  mainRows,
  openTripCard,
  seedApiTripsWithExpenses,
  seedTrip,
  todayAt,
} from '../support'

/**
 * T3 — «Mis fletes» del rediseño Penpot/Stitch: borradores y métricas.
 *
 * Cubre el borrador con faltantes/tiempo guardado/«Seguir editando», el aviso de falta de
 * combustible cuando hay gasto, el borrador legado sin `updatedAt`, las métricas Diésel/Gastos/
 * Abonos con km y saldo, y el subtítulo de escritorio con el conteo del mes actual.
 */

/** La fila que contiene el texto indicado (recorrido, estado o dato visible). */
const rowWith = (page: Page, text: string) => mainRows(page).filter({ hasText: text })

test('un borrador muestra faltantes, tiempo guardado y «Seguir editando»', async ({ page, request }) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'borrador-1',
      updatedAt: todayAt(14, 20),
      origin: 'Maipú',
      product: 'ca-24 Asfalto',
    }),
  ])
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  const row = rowWith(page, 'Maipú → Destino por completar')
  await openTripCard(row)
  await expect(row).toContainText('ca-24 Asfalto')
  await expect(row.getByText('Faltan combustible y gastos', { exact: true })).toBeVisible()
  await expect(row.getByText('Guardado Hoy 14:20', { exact: true })).toBeVisible()

  const edit = row.getByRole('link', { name: 'Seguir editando', exact: true })
  await expect(edit).toBeVisible()
  await expect(edit).toHaveAttribute('href', '/fletes/borrador-1/editar')
  const choose = row.getByRole('link', { name: /^Abrir flete/ })
  await expect(choose).toHaveAttribute('href', '/fletes/borrador-1/editar')
  await expect(choose).toHaveAccessibleName('Abrir flete Maipú → Destino por completar')

  const editBox = await boxOf(edit)
  expect(editBox.height).toBeGreaterThanOrEqual(48)
})

test('el aviso del borrador marca la falta de combustible cuando hay gasto', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'borrador-con-gasto',
        origin: 'ConGasto',
      }),
      seedTrip({
        id: 'borrador-sin-registros',
        origin: 'SinRegistros',
      }),
    ],
    [
      {
        id: 'gasto-1',
        tripId: 'borrador-con-gasto',
        date: '2026-06-14',
        concept: 'Peaje',
        amount: 4000,
        category: 'toll',
        needsReview: false,
      },
    ],
  )
  await page.goto('/fletes')

  const withExpense = rowWith(page, 'ConGasto → Destino por completar')
  await openTripCard(withExpense)
  await expect(withExpense.getByText('Falta combustible', { exact: true })).toBeVisible()

  const withoutRecords = rowWith(page, 'SinRegistros → Destino por completar')
  await openTripCard(withoutRecords)
  await expect(withoutRecords.getByText('Faltan combustible y gastos', { exact: true })).toBeVisible()
})

test('un borrador legado sin updatedAt conserva «Seguir editando» sin inventar hora', async ({
  page,
  request,
}) => {
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: 'borrador-legado',
      updatedAt: '',
      origin: 'Maipú',
      product: 'ca-24 Asfalto',
    }),
  ])
  await page.goto('/fletes')

  const row = rowWith(page, 'Maipú → Destino por completar')
  await openTripCard(row)
  await expect(row.getByRole('link', { name: 'Seguir editando', exact: true })).toBeVisible()
  await expect(row.getByText(/^Guardado /)).toHaveCount(0)
})

test('un flete en curso muestra Diésel, Gastos, Abonos, km y saldo con los gastos guardados', async ({
  page,
  request,
}) => {
  const trip = seedTrip({
    id: 'en-curso',
    date: '2026-06-14',
    guide: '4821',
    origin: 'Santiago',
    destination: 'Temuco',
    product: 'ca-24 Asfalto',
    weight: 18500,
    startOdometer: 120000,
    endOdometer: 120412,
  })
  const expenses = [
    {
      id: 'gasto-1',
      tripId: 'en-curso',
      date: '2026-06-14',
      concept: 'Peaje',
      amount: 62900,
      category: 'toll',
      needsReview: false,
    },
    {
      id: 'gasto-otro-flete',
      tripId: 'otro-flete',
      date: '2026-06-14',
      concept: 'Otro',
      amount: 99999,
      category: 'other',
      needsReview: false,
    },
    {
      id: 'gasto-otro-flete-2',
      tripId: 'otro-flete',
      date: '2026-06-14',
      concept: 'Otro flete 2',
      amount: 88888,
      category: 'other',
      needsReview: false,
    },
  ]

  const otroFlete = seedTrip({
    id: 'otro-flete',
    origin: 'Rancagua',
    destination: 'Curicó',
  })

  await seedApiTripsWithExpenses(page, request, [trip, otroFlete], expenses)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes')

  const row = rowWith(page, 'Santiago → Temuco')
  await expect(mainRows(page)).toHaveCount(2)
  await openTripCard(row)
  await expect(row).toContainText('ca-24 Asfalto · 18,50 toneladas · 412 km')
  await expect(row.getByText('En ruta', { exact: true })).toBeVisible()

  await expect(row.getByText('Diésel', { exact: true })).toBeVisible()
  await expect(row.getByText('Gastos', { exact: true })).toBeVisible()
  await expect(row.getByText('Gastos', { exact: true }).locator('..')).toContainText('$62.900')
  await expect(row.getByText('Abonos', { exact: true })).toBeVisible()
  await expect(row.getByText('$0', { exact: true })).toHaveCount(2)

  await expect(row.getByText('Saldo', { exact: true })).toBeVisible()
  await expect(row.getByText('-$62.900', { exact: true })).toBeVisible()
})

test('el subtítulo de escritorio cuenta solo los fletes del mes actual', async ({ page, request }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({ id: 'del-mes', date: currentMonthDate, origin: 'Maipú' }),
    seedTrip({ id: 'de-noviembre', date: '2026-11-30', origin: 'Rengo' }),
    seedTrip({ id: 'sin-fecha', date: '', origin: 'Quintero' }),
  ])
  await page.goto('/fletes')

  // Solo el flete de diciembre cuenta para el período anunciado; el de noviembre y el sin fecha no.
  await expect(
    page.getByRole('main').getByText(`1 flete registrado en ${currentPeriodLower}.`, {
      exact: true,
    }),
  ).toBeVisible()
})
