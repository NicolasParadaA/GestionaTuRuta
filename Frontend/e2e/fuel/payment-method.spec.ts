import { expect, test } from '../fixtures'
import {
  fuelLoadGroup,
  mainRows,
  openTripCard,
  openTripEditor,
  saveTripAndReturnToList,
  seedApiTripsWithExpenses,
  seedTrip,
  selectTripTab,
} from '../support'

/**
 * S8 — método de pago de las cargas de combustible.
 *
 * Cubre el selector con las etiquetas exactas, el bloqueo de Terminar mientras falte método o el
 * cambio no esté guardado, el borrador con método null, el aviso `Datos faltantes` de una carga
 * histórica/migrada y el fin exitoso cuando todas las cargas ya tienen método.
 */

test('el selector usa las etiquetas exactas y Terminar se bloquea si una carga no tiene método', async ({
  page,
  request,
}) => {
  const tripId = 'flete-metodo-faltante'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-12-14',
      deliveryDate: '2026-12-15',
      freightValue: 1000000,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'Asfalto',
      fuelLoads: [
        { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000, paymentMethod: null },
      ],
    }),
  ])

  await openTripEditor(page, tripId)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await selectTripTab(page, 'Combustible y odómetro')

  const load = fuelLoadGroup(page, 1)
  const method = load.getByLabel('Método de pago', { exact: true })
  await expect(method.locator('option')).toHaveText([
    'Falta especificar',
    'Efectivo',
    'Shell',
    'Copec',
  ])
  await expect(method).toHaveValue('')
  await expect(method).toHaveAttribute('aria-invalid', 'true')

  const missingAlert = page.getByLabel('Datos obligatorios faltantes')
  await expect(missingAlert).toContainText('Método de pago')
  await expect(missingAlert).toContainText('Falta especificar')

  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const finishDialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await expect(finishDialog.getByRole('alert')).toContainText(
    'Falta especificar el método de pago de las cargas para terminar el flete.',
  )
  await finishDialog.getByRole('button', { name: 'Sí, terminar flete', exact: true }).click()
  await expect(finishDialog).toBeVisible()
  await finishDialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(finishDialog).toBeHidden()
})

test('guardar avance permite una carga con método null y la API conserva el borrador', async ({
  page,
  request,
}) => {
  const tripId = 'flete-metodo-borrador'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-12-14',
      deliveryDate: '2026-12-15',
      freightValue: 1000000,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'Asfalto',
      fuelLoads: [
        { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000, paymentMethod: null },
      ],
    }),
  ])

  await openTripEditor(page, tripId)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await saveTripAndReturnToList(page)

  const row = mainRows(page).filter({ hasText: 'Maipú → Rancagua' })
  await expect(row).toHaveCount(1)
  await openTripCard(row)
  await expect(mainRows(page).filter({ hasText: 'Falta especificar' })).toHaveCount(1)
  const stored = (await (await request.get(`/trips/${tripId}`)).json()) as {
    finished: boolean
    fuelLoads: readonly { paymentMethod: string | null }[]
  }
  expect(stored.finished).toBe(false)
  expect(stored.fuelLoads[0]?.paymentMethod).toBeNull()
})

test('cambiar el método sin guardar bloquea Terminar y al guardar Shell permite terminar el flete', async ({
  page,
  request,
}) => {
  const tripId = 'flete-metodo-pago'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-12-14',
      deliveryDate: '2026-12-15',
      freightValue: 1000000,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'Asfalto',
      fuelLoads: [
        { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000, paymentMethod: null },
      ],
    }),
  ])

  await openTripEditor(page, tripId)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await selectTripTab(page, 'Combustible y odómetro')
  await fuelLoadGroup(page, 1)
    .getByLabel('Método de pago', { exact: true })
    .selectOption({ label: 'Shell' })

  // Cambiar el método sin guardar todavía no permite terminar con el valor anterior.
  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const unsavedDialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await expect(unsavedDialog.getByRole('alert')).toContainText(
    'Guarda el avance con el método de pago de las cargas antes de terminar el flete.',
  )
  await unsavedDialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(unsavedDialog).toBeHidden()

  await saveTripAndReturnToList(page)
  const stored = (await (await request.get(`/trips/${tripId}`)).json()) as {
    fuelLoads: readonly { paymentMethod: string | null }[]
  }
  expect(stored.fuelLoads[0]?.paymentMethod).toBe('shell')

  await openTripEditor(page, tripId)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await expect(page.getByLabel('Datos obligatorios faltantes')).toHaveCount(0)
  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const confirmDialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await confirmDialog.getByRole('button', { name: 'Sí, terminar flete', exact: true }).click()
  await expect(confirmDialog).toBeHidden()
  await expect(page.getByRole('main').getByText('Terminado', { exact: true })).toBeVisible()
})

test('una carga histórica sin método muestra Falta especificar y el aviso de Datos faltantes', async ({
  page,
  request,
}) => {
  const tripId = 'flete-legacy-combustible'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-12-10',
      freightValue: 1000000,
      origin: 'Valparaíso',
      destination: 'Santiago',
      product: 'Áridos',
      fuelLoads: [
        {
          id: 'legacy-expense-legacy-petroleo',
          odometer: null,
          liters: null,
          amount: 587103,
          paymentMethod: null,
        },
      ],
    }),
  ])

  await page.goto('/fletes')
  const row = mainRows(page).filter({ hasText: 'Valparaíso → Santiago' })
  await expect(row).toHaveCount(1)
  await openTripCard(row)
  const cardAlert = row.getByLabel('Datos obligatorios faltantes')
  await expect(cardAlert).toHaveClass(/bg-red-50/)
  await expect(cardAlert).toContainText('Método de pago')
  await expect(cardAlert).toContainText('Falta especificar')
  await expect(cardAlert).toContainText('Datos faltantes')

  await openTripEditor(page, tripId)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
  await selectTripTab(page, 'Combustible y odómetro')
  const method = fuelLoadGroup(page, 1).getByLabel('Método de pago', { exact: true })
  await expect(method.locator('option:checked')).toHaveText('Falta especificar')
  await expect(fuelLoadGroup(page, 1).getByText('Datos faltantes', { exact: true })).toBeVisible()
  await expect(page.getByLabel('Datos obligatorios faltantes')).toHaveClass(/bg-red-50/)
})
