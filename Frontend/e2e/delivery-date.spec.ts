import { expect, test, type Page } from './fixtures'
import {
  mainRows,
  openTripCard,
  openTripEditor,
  saveTripAndReturnToList,
  seedApiTripsWithExpenses,
  seedTrip,
} from './support'

/**
 * T8 (S6): fecha de entrega del flete.
 *
 * Cubre el campo `Fecha de entrega` en alta y edición, el guardado de borrador sin fecha, la
 * fecha inválida rechazada por la API, la persistencia y el rechazo a Terminar sin fecha tanto en
 * la interfaz como en la API, y las alertas rojas en tarjeta y editor para registros existentes.
 */

const missingAlert = (page: Page) =>
  page.getByLabel('Datos obligatorios faltantes')

test('Nuevo flete permite guardar borrador sin fecha de entrega y luego persiste la fecha al editar', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes/nuevo')

  const deliveryInput = page.getByLabel('Fecha de entrega', { exact: true })
  await expect(deliveryInput).toBeVisible()
  const kind = await deliveryInput.evaluate(
    (element) => `${element.tagName.toLowerCase()}:${element.getAttribute('type') ?? ''}`,
  )
  expect(kind).toBe('input:date')
  // En un alta no hay alerta de registro existente.
  await expect(missingAlert(page)).toHaveCount(0)

  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-14')
  await page.getByLabel('Valor del flete', { exact: true }).fill('1000000')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByLabel('Producto', { exact: true }).fill('Asfalto')
  await saveTripAndReturnToList(page)

  const row = mainRows(page).filter({ hasText: 'Maipú → Rancagua' })
  await expect(row).toHaveCount(1)
  await openTripCard(row)
  await expect(row.getByText('Fecha de entrega', { exact: true })).toBeVisible()
  await expect(row.getByText('Falta especificar', { exact: true })).toBeVisible()
  const cardAlert = row.getByLabel('Datos obligatorios faltantes')
  await expect(cardAlert).toBeVisible()
  await expect(cardAlert).toHaveClass(/bg-red-50/)
  await expect(cardAlert).toHaveClass(/border-red-200/)

  const listed = (await (await request.get('/trips')).json()) as Array<{
    id: string
    deliveryDate: string | null
  }>
  expect(listed).toHaveLength(1)
  expect(listed[0]?.deliveryDate).toBeNull()
  const tripId = listed[0]?.id ?? ''
  expect(tripId).not.toBe('')

  await openTripEditor(page, tripId)
  await expect(missingAlert(page)).toBeVisible()
  await expect(missingAlert(page).getByText('Falta especificar', { exact: true })).toBeVisible()

  await page.getByLabel('Fecha de entrega', { exact: true }).fill('2026-12-15')
  await expect(missingAlert(page)).toHaveCount(0)
  await saveTripAndReturnToList(page)

  const updatedRow = mainRows(page).filter({ hasText: 'Maipú → Rancagua' })
  await openTripCard(updatedRow)
  await expect(updatedRow).toContainText('Fecha de entrega')
  await expect(updatedRow).toContainText('15-12-2026')
  await expect(updatedRow.getByText('Falta especificar', { exact: true })).toHaveCount(0)

  const stored = (await (await request.get(`/trips/${tripId}`)).json()) as {
    deliveryDate: string | null
  }
  expect(stored.deliveryDate).toBe('2026-12-15')

  await openTripEditor(page, tripId)
  await expect(page.getByLabel('Fecha de entrega', { exact: true })).toHaveValue('2026-12-15')
  await expect(missingAlert(page)).toHaveCount(0)
})

test('la API rechaza fechas de entrega inválidas y la interfaz bloquea Terminar sin fecha', async ({
  page,
  request,
}) => {
  const invalidResponse = await request.post('/trips', {
    data: {
      ...seedTrip({ id: 'flete-fecha-invalida' }),
      deliveryDate: '2026-02-31',
    },
  })
  expect(invalidResponse.status()).toBe(400)
  expect(await invalidResponse.json()).toEqual({ error: { message: 'Invalid trip' } })
  expect(await (await request.get('/trips')).json()).toEqual([])

  const tripId = 'flete-por-terminar-sin-entrega'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-12-14',
      deliveryDate: null,
      freightValue: 1000000,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'ca-24 Asfalto',
    }),
  ])
  await openTripEditor(page, tripId)

  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const blockedDialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await expect(blockedDialog).toBeVisible()
  const alert = blockedDialog.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert).toContainText('Falta especificar la fecha de entrega para terminar el flete.')
  await blockedDialog.getByRole('button', { name: 'Sí, terminar flete', exact: true }).click()
  await expect(blockedDialog).toBeVisible()
  await expect(blockedDialog.getByRole('alert')).toContainText('Falta especificar')
  await blockedDialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(blockedDialog).toBeHidden()

  const stillOpen = (await (await request.get(`/trips/${tripId}`)).json()) as {
    finished: boolean
  }
  expect(stillOpen.finished).toBe(false)

  // La API también rechaza terminar directamente un flete sin fecha.
  const rejected = await request.put(`/trips/${tripId}/finished`, { data: { finished: true } })
  expect(rejected.status()).toBe(400)
  expect(await rejected.json()).toEqual({
    error: { message: 'Trip delivery date is required' },
  })

  await page.getByLabel('Fecha de entrega', { exact: true }).fill('2026-12-16')
  await saveTripAndReturnToList(page)
  await openTripEditor(page, tripId)

  // Cambiar la fecha a otra válida sin guardar no puede terminar con la fecha vieja.
  await page.getByLabel('Fecha de entrega', { exact: true }).fill('2026-12-17')
  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const unsavedDialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await unsavedDialog.getByRole('button', { name: 'Sí, terminar flete', exact: true }).click()
  await expect(unsavedDialog).toBeVisible()
  await expect(unsavedDialog.getByRole('alert')).toContainText(
    'Guarda el avance con la fecha de entrega antes de terminar el flete.',
  )
  const unchanged = (await (await request.get(`/trips/${tripId}`)).json()) as {
    finished: boolean
    deliveryDate: string | null
  }
  expect(unchanged.finished).toBe(false)
  expect(unchanged.deliveryDate).toBe('2026-12-16')
  await unsavedDialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(unsavedDialog).toBeHidden()

  await page.getByLabel('Fecha de entrega', { exact: true }).fill('2026-12-16')
  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await dialog.getByRole('button', { name: 'Sí, terminar flete', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('main').getByText('Terminado', { exact: true })).toBeVisible()

  const finished = (await (await request.get(`/trips/${tripId}`)).json()) as {
    finished: boolean
    deliveryDate: string | null
  }
  expect(finished.finished).toBe(true)
  expect(finished.deliveryDate).toBe('2026-12-16')
})

test('un flete abierto con llegada y fecha de entrega histórica null sigue En ruta y muestra alerta roja en tarjeta y editor', async ({
  page,
  request,
}) => {
  const tripId = 'flete-completado-sin-entrega'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-12-10',
      deliveryDate: null,
      freightValue: 1000000,
      origin: 'Valparaíso',
      destination: 'Santiago',
      product: 'Áridos',
      arrival: '12:00',
    }),
  ])
  await page.goto('/fletes')

  const row = mainRows(page).filter({ hasText: 'Valparaíso → Santiago' })
  await expect(row.getByText('En ruta', { exact: true })).toBeVisible()
  await expect(row.getByText('Sin terminar', { exact: true })).toBeVisible()
  await expect(row.getByText('Completado', { exact: true })).toHaveCount(0)
  await openTripCard(row)
  await expect(row.getByLabel('Datos obligatorios faltantes')).toBeVisible()
  await expect(row.getByText('Fecha de entrega', { exact: true })).toBeVisible()
  await expect(row.getByText('Falta especificar', { exact: true })).toBeVisible()

  await openTripEditor(page, tripId)
  const detail = missingAlert(page)
  await expect(detail).toBeVisible()
  await expect(detail).toHaveClass(/bg-red-50/)
  await expect(detail.getByText('Fecha de entrega', { exact: true })).toBeVisible()
  await expect(detail.getByText('Falta especificar', { exact: true })).toBeVisible()
})
