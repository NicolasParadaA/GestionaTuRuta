import { expect, test, type Page } from './fixtures'
import {
  installClock,
  mainRows,
  openTripCard,
  openTripEditor,
  saveTripAndReturnToList,
  seedApiTripsWithExpenses,
  seedExpense,
  seedTrip,
} from './support'

/**
 * T10 (S9): valor del flete, arriendo de rampla (13%), comisión (10%), resultado y utilidad.
 *
 * Cubre el campo y su prompt, el borrador vacío o en cero, la alerta `Falta especificar` en
 * tarjeta y editor, el bloqueo de Terminar sin valor guardado, el desglose CLP en ambos lugares y
 * la gráfica de Inicio del mes actual agrupada por fecha de entrega, sin fletes faltantes.
 */

const missingAlert = (page: Page) => page.getByLabel('Datos obligatorios faltantes')

test('Valor del flete se guarda como borrador vacío o cero, alerta su falta y la API rechaza inválidos', async ({
  page,
  request,
}) => {
  test.setTimeout(180000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes/nuevo')

  const input = page.getByLabel('Valor del flete', { exact: true })
  await expect(input).toBeVisible()
  await expect(input).toHaveAttribute('placeholder', 'Ingrese valor del flete')

  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-14')
  await page.getByLabel('Fecha de entrega', { exact: true }).fill('2026-12-15')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByLabel('Producto', { exact: true }).fill('Asfalto')
  await saveTripAndReturnToList(page)

  const row = mainRows(page).filter({ hasText: 'Maipú → Rancagua' })
  await expect(row).toHaveCount(1)
  await openTripCard(row)
  const cardAlert = row.getByLabel('Datos obligatorios faltantes')
  await expect(cardAlert).toBeVisible()
  await expect(cardAlert).toHaveClass(/bg-red-50/)
  await expect(cardAlert.getByText('Valor del flete', { exact: true })).toBeVisible()
  await expect(cardAlert.getByText('Falta especificar', { exact: true })).toBeVisible()

  const listed = (await (await request.get('/trips')).json()) as Array<{
    id: string
    freightValue: number | null
  }>
  expect(listed).toHaveLength(1)
  expect(listed[0]?.freightValue).toBeNull()
  const tripId = listed[0]?.id ?? ''
  expect(tripId).not.toBe('')

  await openTripEditor(page, tripId)
  const detail = missingAlert(page)
  await expect(detail).toBeVisible()
  await expect(detail.getByText('Valor del flete', { exact: true })).toBeVisible()
  await expect(detail.getByText('Falta especificar', { exact: true })).toBeVisible()

  // Cero se trata como faltante para Terminar, pero Guardar avance lo permite.
  await page.getByLabel('Valor del flete', { exact: true }).fill('0')
  await expect(missingAlert(page)).toBeVisible()
  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await expect(dialog.getByRole('alert')).toContainText(
    'Falta especificar el valor del flete para terminar el flete.',
  )
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(dialog).toBeHidden()

  await saveTripAndReturnToList(page)
  const stored = (await (await request.get(`/trips/${tripId}`)).json()) as {
    finished: boolean
    freightValue: number | null
  }
  expect(stored.finished).toBe(false)
  expect(stored.freightValue).toBe(0)

  for (const freightValue of [-100, 'mucho']) {
    const invalid = await request.post('/trips', {
      data: {
        ...seedTrip({ id: 'flete-valor-invalido' }),
        freightValue,
      },
    })
    expect(invalid.status()).toBe(400)
    expect(await invalid.json()).toEqual({ error: { message: 'Invalid trip' } })
  }
})

test('Valor del flete agrupa miles mientras se escribe, acepta valor pegado formateado y persiste el entero crudo', async ({
  page,
  request,
}) => {
  test.setTimeout(180000)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/fletes/nuevo')

  const input = page.getByLabel('Valor del flete', { exact: true })
  await input.pressSequentially('1000000')
  await expect(input).toHaveValue('1.000.000')

  // La validación existente conserva lo tecleado y bloquea el guardado inválido.
  await input.fill('-100')
  await expect(input).toHaveValue('-100')
  await expect(
    page.getByText('El valor del flete no puede ser negativo.', { exact: true }),
  ).toBeVisible()
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await input.fill('mucho')
  await expect(input).toHaveValue('mucho')
  await expect(
    page.getByText('Escribe el valor del flete como un número, por ejemplo 1.000.000.', {
      exact: true,
    }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL('/fletes/nuevo')
  await expect(
    page
      .getByRole('alert')
      .filter({ hasText: 'Revisa el valor del flete: debe ser un número no negativo.' }),
  ).toBeVisible()
  expect(await (await request.get('/trips')).json()).toEqual([])

  // Un valor formateado pegado se conserva agrupado y se lee como el mismo entero.
  await input.fill('')
  await input.click()
  await page.keyboard.insertText('1.000.000')
  await expect(input).toHaveValue('1.000.000')

  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-14')
  await page.getByLabel('Fecha de entrega', { exact: true }).fill('2026-12-15')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByLabel('Producto', { exact: true }).fill('Asfalto')
  await saveTripAndReturnToList(page)

  const stored = (await (await request.get('/trips')).json()) as readonly {
    id: string
    freightValue: unknown
  }[]
  expect(stored).toHaveLength(1)
  expect(stored[0]?.freightValue).toBe(1000000)
  const tripId = stored[0]?.id ?? ''

  await openTripEditor(page, tripId)
  await expect(page.getByLabel('Valor del flete', { exact: true })).toHaveValue('1.000.000')
  await page.reload()
  await expect(page.getByLabel('Valor del flete', { exact: true })).toHaveValue('1.000.000')
})

test('Terminar exige el valor del flete guardado y tarjeta y editor muestran el desglose y la utilidad', async ({
  page,
  request,
}) => {
  test.setTimeout(180000)
  const tripId = 'flete-ganancia'
  await seedApiTripsWithExpenses(page, request, [
    seedTrip({
      id: tripId,
      date: '2026-12-14',
      deliveryDate: '2026-12-15',
      freightValue: null,
      origin: 'Maipú',
      destination: 'Rancagua',
      product: 'ca-24 Asfalto',
      fuelLoads: [
        { id: 'carga-1', odometer: 1000, liters: 80, amount: 80000, paymentMethod: 'cash' },
      ],
      advances: [
        {
          id: 'abono-1',
          date: '2026-12-14',
          concept: 'Abono',
          amount: 100000,
          category: 'toll',
        },
      ],
    }),
  ])

  await openTripEditor(page, tripId)
  const freightInput = page.getByLabel('Valor del flete', { exact: true })
  await freightInput.fill('1.000.000')
  const breakdown = page.getByRole('region', { name: 'Ganancia del flete' })
  await expect(breakdown).toBeVisible()
  for (const text of [
    'Valor del flete',
    '$1.000.000',
    'Arriendo de rampla (13%)',
    '$130.000',
    'Comisión (10%)',
    '$87.000',
    'Resultado',
    '$783.000',
    'Utilidad',
    '$703.000',
  ]) {
    await expect(breakdown).toContainText(text)
  }

  // Cambiar el valor sin guardar no permite terminar con el valor viejo.
  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const unsavedDialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await expect(unsavedDialog.getByRole('alert')).toContainText(
    'Guarda el avance con el valor del flete antes de terminar el flete.',
  )
  await unsavedDialog.getByRole('button', { name: 'Sí, terminar flete', exact: true }).click()
  await expect(unsavedDialog).toBeVisible()
  const stillOpen = (await (await request.get(`/trips/${tripId}`)).json()) as {
    finished: boolean
    freightValue: number | null
  }
  expect(stillOpen.finished).toBe(false)
  expect(stillOpen.freightValue).toBeNull()
  await unsavedDialog.getByRole('button', { name: 'Cancelar', exact: true }).click()
  await expect(unsavedDialog).toBeHidden()

  await saveTripAndReturnToList(page)
  const row = mainRows(page).filter({ hasText: 'Maipú → Rancagua' })
  await openTripCard(row)
  await expect(row.getByLabel('Datos obligatorios faltantes')).toHaveCount(0)
  const cardBreakdown = row.getByRole('region', { name: 'Ganancia del flete' })
  await expect(cardBreakdown).toContainText('$1.000.000')
  await expect(cardBreakdown).toContainText('$130.000')
  await expect(cardBreakdown).toContainText('$87.000')
  await expect(cardBreakdown).toContainText('$783.000')
  await expect(cardBreakdown).toContainText('$703.000')

  await openTripEditor(page, tripId)
  await expect(page.getByLabel('Valor del flete', { exact: true })).toHaveValue('1.000.000')
  await page.getByRole('button', { name: 'Terminar flete', exact: true }).click()
  const confirmDialog = page.getByRole('dialog', { name: '¿Terminar este flete?' })
  await confirmDialog.getByRole('button', { name: 'Sí, terminar flete', exact: true }).click()
  await expect(confirmDialog).toBeHidden()
  await expect(page.getByRole('main').getByText('Terminado', { exact: true })).toBeVisible()

  const stored = (await (await request.get(`/trips/${tripId}`)).json()) as {
    finished: boolean
    freightValue: number | null
  }
  expect(stored.finished).toBe(true)
  expect(stored.freightValue).toBe(1000000)
})

test('Inicio muestra barras por flete y total acumulado del mes por fecha de entrega, excluyendo faltantes', async ({
  page,
  request,
}) => {
  test.setTimeout(180000)
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await seedApiTripsWithExpenses(
    page,
    request,
    [
      seedTrip({
        id: 'diciembre-a',
        date: '2026-12-14',
        deliveryDate: '2026-12-10',
        origin: 'Maipú',
        destination: 'Rancagua',
        product: 'Asfalto',
        freightValue: 1000000,
        fuelLoads: [
          { id: 'carga-a', odometer: 1000, liters: 10, amount: 80000, paymentMethod: 'cash' },
        ],
      }),
      seedTrip({
        id: 'diciembre-b',
        date: '2026-12-14',
        deliveryDate: '2026-12-12',
        origin: 'Santiago',
        destination: 'Temuco',
        product: 'Asfalto',
        freightValue: 2000000,
        fuelLoads: [
          { id: 'carga-b', odometer: 1000, liters: 10, amount: 60000, paymentMethod: 'cash' },
        ],
      }),
      seedTrip({
        id: 'diciembre-sin-valor',
        date: '2026-12-14',
        deliveryDate: '2026-12-13',
        origin: 'SinValor',
        destination: 'Norte',
        product: 'Asfalto',
        freightValue: null,
      }),
      seedTrip({
        id: 'sin-entrega',
        date: '2026-12-14',
        deliveryDate: null,
        origin: 'SinEntrega',
        destination: 'Sur',
        product: 'Asfalto',
        freightValue: 500000,
      }),
      seedTrip({
        id: 'mes-anterior',
        date: '2026-11-14',
        deliveryDate: '2026-11-30',
        origin: 'MesAnterior',
        destination: 'Sur',
        product: 'Asfalto',
        freightValue: 500000,
      }),
    ],
    [
      seedExpense({
        id: 'gasto-b',
        tripId: 'diciembre-b',
        date: '2026-12-12',
        concept: 'Peaje',
        amount: 40000,
        category: 'toll',
        needsReview: false,
      }),
      seedExpense({
        id: 'gasto-a',
        tripId: 'diciembre-a',
        date: '2026-12-10',
        concept: 'Almuerzo',
        amount: 10000,
        category: 'other',
        needsReview: false,
      }),
    ],
  )

  await page.goto('/')
  const chart = page.getByRole('main').getByRole('region', { name: 'Ganancia del mes' })
  await expect(chart).toBeVisible()
  await expect(chart.getByRole('heading', { name: 'Ganancia del mes' })).toBeVisible()
  await expect(chart.getByText('Total del mes', { exact: true })).toBeVisible()
  await expect(chart.getByText('$2.159.000', { exact: true })).toBeVisible()
  await expect(chart.locator('li')).toHaveCount(2)
  await expect(chart.getByText('Maipú → Rancagua', { exact: true })).toBeVisible()
  await expect(chart.getByText('$693.000', { exact: true })).toBeVisible()
  await expect(chart.getByText('Santiago → Temuco', { exact: true })).toBeVisible()
  await expect(chart.getByText('$1.466.000', { exact: true })).toBeVisible()
  await expect(chart).not.toContainText('SinValor')
  await expect(chart).not.toContainText('SinEntrega')
  await expect(chart).not.toContainText('MesAnterior')
})
