import { expect, test, type Page } from '../fixtures'
import {
  boxOf,
  currentMonthDate,
  money,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
  todayAt,
  yesterdayAt,
} from '../support'

/**
 * T6 — Inicio: resumen (S6, S9, S10).
 *
 * Cubre el conteo de fletes, borradores y gasto mensual con el último borrador retomado, y que
 * Inicio lea fletes, cargas y gastos de la API.
 *
 * El reloj se fija en diciembre de 2026 al mediodía local, antes de navegar en todas las pruebas.
 */

/** El enlace de una acción de Inicio, buscado dentro del contenido principal. */
const mainLink = (page: Page, name: string) =>
  page.getByRole('main').getByRole('link', { name, exact: true })

test('el inicio móvil cuenta fletes, borradores y gasto mensual de la API y retoma el último borrador', async ({
  page,
  request,
}) => {
  const latestDraft = seedTrip({
    id: 'borrador-reciente',
    updatedAt: todayAt(14, 20),
    date: currentMonthDate,
    origin: 'Maipú',
    destination: '',
    product: 'ca-24 Asfalto',
  })
  const olderDraft = seedTrip({
    id: 'borrador-viejo',
    updatedAt: yesterdayAt(10, 0),
    date: currentMonthDate,
    deliveryDate: currentMonthDate,
    origin: 'Otra',
    destination: '',
    product: 'Otro Producto',
    fuelLoads: [
      { id: 'carga-1', odometer: 1000, liters: 100, amount: 100000, paymentMethod: 'cash' },
    ],
  })
  const completedTrip = seedTrip({
    id: 'completado',
    updatedAt: yesterdayAt(9, 0),
    date: currentMonthDate,
    origin: 'San Bernardo',
    destination: 'Rancagua',
    product: 'ca-24 Asfalto',
    arrival: '10:00',
  })
  const inRouteTrip = seedTrip({
    id: 'en-ruta',
    updatedAt: yesterdayAt(8, 0),
    date: currentMonthDate,
    origin: 'Maipú',
    destination: 'Valparaíso',
    product: 'ca-24 Asfalto',
  })
  const expenses = [
    seedExpense({
      id: 'gasto-peaje',
      tripId: completedTrip.id,
      date: currentMonthDate,
      concept: 'Peaje',
      amount: 4000,
      category: 'toll',
      needsReview: false,
    }),
    seedExpense({
      id: 'gasto-estacionamiento',
      tripId: completedTrip.id,
      date: currentMonthDate,
      concept: 'Estacionamiento',
      amount: 12000,
      category: 'other',
      needsReview: false,
    }),
  ]

  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(
    page,
    request,
    [latestDraft, olderDraft, completedTrip, inRouteTrip],
    expenses,
  )
  const olderStoredResponse = await request.get(`/trips/${olderDraft.id}`)
  expect(olderStoredResponse.status()).toBe(200)
  const olderStored = (await olderStoredResponse.json()) as {
    fuelLoads: readonly { id: string; amount: number | null }[]
  }
  expect(olderStored.fuelLoads).toHaveLength(1)
  expect(olderStored.fuelLoads[0]?.amount).toBe(100000)
  await page.goto('/')

  // 100.000 de la carga de combustible de `olderDraft` + 4.000 del peaje + 12.000 del estacionamiento.
  const expectedTotalSpent =
    olderDraft.fuelLoads.reduce((total, load) => total + (load.amount ?? 0), 0) +
    expenses.reduce((total, expense) => total + (expense.amount ?? 0), 0)
  const totalSpent = money(expectedTotalSpent)
  await expect(
    page
      .getByRole('main')
      .getByText('4 fletes registrados · 2 en borrador', { exact: true }),
  ).toBeVisible()
  await expect(
    page
      .getByRole('main')
      .getByText(`Combustible y peajes · ${totalSpent}`, { exact: true }),
  ).toBeVisible()

  await expect(page.getByRole('heading', { name: 'Para retomar' })).toBeVisible()
  await expect(
    page.getByRole('main').getByText('Borrador sin cerrar', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText('Maipú → Por completar', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText('ca-24 Asfalto · Hoy 14:20', { exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText('Otro Producto')

  const continueLink = mainLink(page, 'Continuar')
  await expect(continueLink).toHaveAttribute('href', '/fletes/borrador-reciente/editar')
  const continueBox = await boxOf(continueLink)
  expect(continueBox.height).toBeGreaterThanOrEqual(48)
})

test('sin borradores en la API, el inicio no muestra «Para retomar»', async ({
  page,
  request,
}) => {
  const completedMorning = seedTrip({
    id: 'completado-manana',
    updatedAt: todayAt(10, 0),
    date: currentMonthDate,
    origin: 'San Bernardo',
    destination: 'Rancagua',
    product: 'ca-24 Asfalto',
    arrival: '10:00',
  })
  const completedAfternoon = seedTrip({
    id: 'completado-tarde',
    updatedAt: yesterdayAt(18, 30),
    date: currentMonthDate,
    origin: 'Maipú',
    destination: 'Valparaíso',
    product: 'ca-24 Asfalto',
    arrival: '19:00',
  })

  await page.setViewportSize({ width: 390, height: 844 })
  await seedApiTripsWithExpenses(page, request, [completedMorning, completedAfternoon])
  await page.goto('/')

  await expect(
    page.getByRole('main').getByText('2 fletes registrados · 0 en borrador', { exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Para retomar' })).toHaveCount(0)
  await expect(
    page.getByRole('main').getByRole('region', { name: 'Flete reciente' }),
  ).toHaveCount(0)
})
