import { expect, test, type APIRequestContext, type Page } from '../fixtures'
import {
  fuelLoadGroup,
  openTripEditor,
  seedApiTripsWithExpenses,
  seedTrip,
  selectTripTab,
} from '../support'

/**
 * S2/S4/S8 — fecha de carga y número de guía de las cargas de combustible.
 *
 * Cubre que ambos datos son obligatorios en toda carga con contenido, que la fecha debe ser real
 * y no futura, que la guía admite de 1 a 40 caracteres y es única dentro del flete comparando sin
 * distinguir mayúsculas ni espacios en los extremos, que Guardar avance y Terminar flete se
 * bloquean con los mensajes exactos, y que la API rechaza las mismas entradas antes de guardar.
 */

const validLoad = {
  id: 'carga-1',
  odometer: 120100,
  liters: 80,
  amount: 95000,
  paymentMethod: 'cash' as const,
  fuelDate: '2026-12-14',
  fuelGuide: 'G-1',
}

/** Sirve la lectura del flete con una guía histórica mayor a 40 caracteres. */
async function serveLegacyOverlongGuide(
  page: Page,
  tripId: string,
  loadId: string,
): Promise<void> {
  await page.route(`**/trips/${tripId}`, async (route) => {
    if (route.request().method() !== 'GET') {
      await route.continue()
      return
    }
    const response = await route.fetch()
    const payload = (await response.json()) as Record<string, unknown>
    const rawLoads = payload['fuelLoads']
    if (!Array.isArray(rawLoads)) {
      await route.fulfill({ response, json: payload })
      return
    }
    const fuelLoads = rawLoads.map((raw) => {
      if (typeof raw !== 'object' || raw === null) return raw
      const load = raw as Record<string, unknown>
      return load['id'] === loadId ? { ...load, fuelGuide: `${'G'.repeat(40)}X` } : raw
    })
    await route.fulfill({ response, json: { ...payload, fuelLoads } })
  })
}

async function storedFuelLoads(
  request: APIRequestContext,
  tripId: string,
) {
  const response = await request.get(`/trips/${tripId}`)
  expect(response.status()).toBe(200)
  return (await response.json()) as {
    finished: boolean
    fuelLoads: readonly {
      id: string
      paymentMethod: string | null
      fuelDate: string | null
      fuelGuide: string | null
      creditPaid: boolean
      creditPaidAt: string | null
    }[]
  }
}

test('Guardar avance exige fecha real no futura y guía de 1-40 única dentro del flete', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const tripId = 'flete-campos-carga'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-12-01',
      deliveryDate: '2026-12-15',
      freightValue: 1000000,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'Asfalto',
      fuelLoads: [],
    }),
  ])
  await openTripEditor(page, tripId)
  await selectTripTab(page, 'Combustible y odómetro')

  const load = fuelLoadGroup(page, 1)
  await load.getByLabel('Odómetro carga', { exact: true }).fill('120100')
  await load.getByLabel('Litros', { exact: true }).fill('80')
  await load.getByLabel('Monto (CLP)', { exact: true }).fill('95000')
  await load.getByLabel('Método de pago', { exact: true }).selectOption({ label: 'Efectivo' })
  await expect(load.getByLabel('Fecha de carga', { exact: true })).toHaveValue('')
  await expect(load.getByLabel('Número de guía', { exact: true })).toHaveValue('')
  await expect(load.getByText('Falta completar', { exact: true })).toHaveCount(2)

  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL(`/fletes/${tripId}/editar`)
  await expect(
    page.getByRole('alert').filter({ hasText: 'Falta completar la fecha de carga.' }),
  ).toBeVisible()

  await load.getByLabel('Fecha de carga', { exact: true }).fill('2026-12-20')
  await expect(load.getByText('Fecha inválida', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'Fecha inválida: la fecha de carga debe ser una fecha real y no futura.' }),
  ).toBeVisible()

  await load.getByLabel('Fecha de carga', { exact: true }).fill('2026-12-14')
  await expect(load.getByRole('alert')).toHaveCount(1)
  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'Falta completar el número de guía.' }),
  ).toBeVisible()

  const fortyChars = 'G'.repeat(40)
  const guide = load.getByLabel('Número de guía', { exact: true })
  await expect(guide).toHaveAttribute('maxlength', '40')
  await guide.fill(fortyChars)
  await expect(load.getByRole('alert')).toHaveCount(0)
  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL('/fletes')

  const saved = await storedFuelLoads(request, tripId)
  expect(saved.fuelLoads).toEqual([
    {
      id: expect.any(String),
      odometer: 120100,
      liters: 80,
      amount: 95000,
      paymentMethod: 'cash',
      fuelDate: '2026-12-14',
      fuelGuide: fortyChars,
      creditPaid: false,
      creditPaidAt: null,
    },
  ])

  await openTripEditor(page, tripId)
  await selectTripTab(page, 'Combustible y odómetro')
  await page.getByRole('button', { name: 'Agregar otra carga', exact: true }).click()
  const duplicate = fuelLoadGroup(page, 2)
  await duplicate.getByLabel('Odómetro carga', { exact: true }).fill('120200')
  await duplicate.getByLabel('Litros', { exact: true }).fill('40')
  await duplicate.getByLabel('Monto (CLP)', { exact: true }).fill('45000')
  await duplicate.getByLabel('Método de pago', { exact: true }).selectOption({ label: 'Copec (crédito)' })
  await duplicate.getByLabel('Fecha de carga', { exact: true }).fill('2026-12-13')
  await duplicate
    .getByLabel('Número de guía', { exact: true })
    .fill(fortyChars.toLowerCase())
  await expect(fuelLoadGroup(page, 1).getByText('Guía duplicada', { exact: true })).toBeVisible()
  await expect(duplicate.getByText('Guía duplicada', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL(`/fletes/${tripId}/editar`)
  await expect(
    page
      .getByRole('alert')
      .filter({
        hasText: 'Guía duplicada: los números de guía no pueden repetirse dentro del mismo flete.',
      }),
  ).toBeVisible()
  expect((await storedFuelLoads(request, tripId)).fuelLoads).toHaveLength(1)
})

test('Terminar flete bloquea con guía demasiado larga, fecha faltante, fecha futura y guía faltante', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const tripId = 'flete-terminar-cargas'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-12-01',
      deliveryDate: '2026-12-15',
      freightValue: 1000000,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'Asfalto',
      fuelLoads: [validLoad],
    }),
  ])
  await serveLegacyOverlongGuide(page, tripId, validLoad.id)
  await openTripEditor(page, tripId)
  await selectTripTab(page, 'Combustible y odómetro')
  const load = fuelLoadGroup(page, 1)
  const date = load.getByLabel('Fecha de carga', { exact: true })
  const guide = load.getByLabel('Número de guía', { exact: true })
  await expect(load.getByText('Máximo 40 caracteres', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  let dialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await expect(dialog.getByRole('alert')).toContainText(
    'Máximo 40 caracteres: revisa el número de guía de las cargas para terminar el flete.',
  )
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dialog).toBeHidden()

  await date.fill('')
  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  dialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await expect(dialog.getByRole('alert')).toContainText(
    'Falta completar la fecha de carga de las cargas para terminar el flete.',
  )
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()

  await date.fill('2026-12-20')
  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  dialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await expect(dialog.getByRole('alert')).toContainText(
    'Fecha inválida: la fecha de carga debe ser una fecha real y no futura para terminar el flete.',
  )
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()

  await date.fill('2026-12-14')
  await guide.fill('')
  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  dialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await expect(dialog.getByRole('alert')).toContainText(
    'Falta completar el número de guía de las cargas para terminar el flete.',
  )
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dialog).toBeHidden()

  const stored = await storedFuelLoads(request, tripId)
  expect(stored.finished).toBe(false)
  expect(stored.fuelLoads[0]).toMatchObject({
    fuelDate: '2026-12-14',
    fuelGuide: 'G-1',
  })
})

test('la API rechaza fecha inválida o futura y guía vacía o mayor a 40, y acepta 40 recortada', async ({
  request,
}) => {
  const base = seedTrip({
    id: 'flete-api-fecha-guia',
    date: '2026-12-01',
    deliveryDate: '2026-12-15',
    freightValue: 1000000,
    origin: 'Maipú',
    destination: 'Rancagua',
    product: 'Asfalto',
    fuelLoads: [],
  })
  const payload = (load: Record<string, unknown>) => ({
    ...base,
    fuelLoads: [{ ...validLoad, ...load }],
  })

  for (const invalid of [
    { fuelDate: null },
    { fuelDate: '' },
    { fuelDate: '2026-02-30' },
    { fuelDate: '2099-01-01' },
    { fuelGuide: null },
    { fuelGuide: '   ' },
    { fuelGuide: 'A'.repeat(41) },
  ]) {
    const response = await request.post('/trips', { data: payload(invalid) })
    expect(response.status(), JSON.stringify(invalid)).toBe(400)
    expect(await response.json()).toEqual({ error: { message: 'Invalid trip' } })
  }

  const fortyChars = 'G'.repeat(40)
  const created = await request.post('/trips', {
    data: payload({ fuelGuide: `  ${fortyChars}  ` }),
  })
  expect(created.status()).toBe(201)
  const stored = await storedFuelLoads(request, base.id)
  expect(stored.fuelLoads).toEqual([
    expect.objectContaining({
      id: 'carga-1',
      paymentMethod: 'cash',
      fuelDate: '2026-12-14',
      fuelGuide: fortyChars,
      creditPaid: false,
      creditPaidAt: null,
    }),
  ])

  const duplicateId = 'flete-api-guia-duplicada'
  const duplicate = await request.post('/trips', {
    data: {
      ...base,
      id: duplicateId,
      fuelLoads: [
        { ...validLoad, id: 'carga-1', fuelGuide: 'Dup-1' },
        { ...validLoad, id: 'carga-2', fuelGuide: ' dup-1 ' },
      ],
    },
  })
  expect(duplicate.status()).toBe(409)
  expect(await duplicate.json()).toEqual({
    error: {
      code: 'FUEL_GUIDE_DUPLICATE',
      message: 'Fuel guide must be unique within a trip',
    },
  })
  expect((await request.get(`/trips/${duplicateId}`)).status()).toBe(404)

  const nonCredit = await request.put(`/trips/${base.id}/fuel-loads/carga-1/credit`, {
    data: { paid: true, paidAt: '2026-12-15T12:00:00.000Z' },
  })
  expect(nonCredit.status()).toBe(409)
  expect(await nonCredit.json()).toEqual({
    error: {
      code: 'FUEL_LOAD_NOT_CREDIT_METHOD',
      message: 'Fuel load payment method does not support credit',
    },
  })
})
