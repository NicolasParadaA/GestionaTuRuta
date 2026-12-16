import { expect, test, type Locator, type Page } from '@playwright/test'

/**
 * T4 — «Mis gastos» del rediseño Penpot/Stitch (S5, S8, S10).
 *
 * Cubre el resumen mensual con bordes de mes calendario, los chips de categoría, la lista
 * unificada de movimientos (orden, metadatos, iconos y «Por revisar»), el formato de fecha
 * móvil/escritorio, la apertura de fletes desde una carga, el modal de alta/edición con
 * categoría/revisión y su eliminación con ConfirmDialog, los campos de gasto en el editor del
 * flete, y la cabecera/acción fija con objetivos táctiles de 48 px.
 *
 * El reloj de cada prueba se fija en diciembre de 2026 antes de navegar: el resumen mensual y el
 * período visible dependen de la fecha local y no pueden cambiar a medianoche ni al cruzar el mes.
 */

const tripsKey = 'mi-cuaderno-de-ruta.fletes.v1'
const expensesKey = 'mi-cuaderno-de-ruta.gastos.v1'

/** Quince de diciembre de 2026 al mediodía local, fijo para todas las pruebas de este archivo. */
const fixedNow = new Date(2026, 11, 15, 12, 0, 0)

const movementRows = (page: Page) => page.getByRole('main').getByRole('listitem')

/** Caja visible de un elemento, con fallo explícito si no se pudo medir. */
async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  expect(box, 'el elemento tiene una caja visible').not.toBeNull()
  if (box === null) throw new Error('sin caja visible')
  return box
}

type SeedTrip = ReturnType<typeof seedTrip>

/** Un flete con la forma completa que lee `localStorageTripRepository`, modificable por prueba. */
function seedTrip(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'flete',
    updatedAt: '',
    date: '',
    guide: '',
    origin: '',
    destination: '',
    product: '',
    weight: null,
    startOdometer: null,
    endOdometer: null,
    fuelLoads: [],
    departure: '',
    arrival: '',
    notes: '',
    advances: [],
    expenses: [],
    ...overrides,
  }
}

/** Un gasto guardado con los campos nuevos de S8. */
function seedExpense(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'gasto',
    tripId: null,
    date: '',
    concept: '',
    amount: null,
    category: 'other',
    needsReview: false,
    ...overrides,
  }
}

/** Fija el reloj e instala fletes/gastos antes de que la aplicación cargue. */
async function seedStorage(
  page: Page,
  trips: readonly SeedTrip[],
  expenses: readonly Record<string, unknown>[] = [],
): Promise<void> {
  await page.clock.install({ time: fixedNow })
  await page.addInitScript(
    ({
      tripsStorageKey,
      expensesStorageKey,
      seededTrips,
      seededExpenses,
    }: {
      tripsStorageKey: string
      expensesStorageKey: string
      seededTrips: readonly unknown[]
      seededExpenses: readonly unknown[]
    }) => {
      // Solo sembrar la primera carga: recargar o navegar después debe leer lo que la app guardó.
      if (
        window.localStorage.getItem(tripsStorageKey) !== null ||
        window.localStorage.getItem(expensesStorageKey) !== null
      ) {
        return
      }
      window.localStorage.setItem(tripsStorageKey, JSON.stringify(seededTrips))
      window.localStorage.setItem(expensesStorageKey, JSON.stringify(seededExpenses))
    },
    {
      tripsStorageKey: tripsKey,
      expensesStorageKey: expensesKey,
      seededTrips: trips,
      seededExpenses: expenses,
    },
  )
}

/** Abre un gasto desde su fila de la lista de movimientos. */
async function openExpenseEdit(page: Page, rowText: string) {
  const row = movementRows(page).filter({ hasText: rowText })
  await row.getByRole('button').click()
  return page.getByRole('dialog', { name: 'Editar gasto' })
}

test('el resumen mensual calcula cargas, gastos, abonos y bordes del mes calendario actual', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })

  const decTrip = seedTrip({
    id: 'diciembre',
    date: '2026-12-10',
    origin: 'Santiago',
    destination: 'Temuco',
    fuelLoads: [
      { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000 },
      { id: 'carga-2', odometer: 120400, liters: 40, amount: 43000 },
    ],
    advances: [
      { id: 'abono-1', date: '2026-12-10', concept: 'Abono', amount: 300000 },
      { id: 'abono-2', date: '2026-12-11', concept: 'Abono', amount: 130000 },
    ],
  })
  const decStartTrip = seedTrip({
    id: 'diciembre-inicio',
    date: '2026-12-01',
    origin: 'Valparaíso',
    destination: 'Santiago',
    fuelLoads: [{ id: 'carga-3', odometer: 120500, liters: 15, amount: 7600 }],
    advances: [{ id: 'abono-3', date: '2026-12-01', concept: 'Abono', amount: 50000 }],
  })
  const novTrip = seedTrip({
    id: 'noviembre',
    date: '2026-11-30',
    origin: 'Rancagua',
    destination: 'Talca',
    fuelLoads: [{ id: 'carga-4', odometer: 120000, liters: 100, amount: 100000 }],
    advances: [{ id: 'abono-4', date: '2026-11-30', concept: 'Abono', amount: 999999 }],
  })
  const janTrip = seedTrip({
    id: 'enero',
    date: '2027-01-01',
    origin: 'Talca',
    destination: 'Concepción',
    fuelLoads: [{ id: 'carga-5', odometer: 120000, liters: 50, amount: 50000 }],
    advances: [{ id: 'abono-5', date: '2027-01-01', concept: 'Abono', amount: 888888 }],
  })

  await seedStorage(page, [decTrip, decStartTrip, novTrip, janTrip], [
    // Gasto de combustible con fecha vacía: hereda la fecha del flete (10-12) y entra al mes.
    seedExpense({
      id: 'gasto-combustible-flete',
      tripId: 'diciembre',
      date: '',
      concept: 'Bencina bidón',
      amount: 8000,
      category: 'fuel',
    }),
    // Gasto de combustible general dentro del mes.
    seedExpense({
      id: 'gasto-combustible-general',
      tripId: null,
      date: '2026-12-05',
      concept: 'Combustible generador',
      amount: 1000,
      category: 'fuel',
    }),
    // Peaje con fecha vacía: hereda la del flete y suma a Peajes y otros.
    seedExpense({
      id: 'gasto-peaje',
      tripId: 'diciembre',
      date: '',
      concept: 'Peaje Angostura',
      amount: 18400,
      category: 'toll',
      needsReview: true,
    }),
    // Gasto de otros dentro del mes.
    seedExpense({
      id: 'gasto-otros',
      tripId: null,
      date: '2026-12-15',
      concept: 'Colación',
      amount: 9500,
      category: 'other',
    }),
    // Gasto de un flete de noviembre con fecha vacía: queda fuera del mes de diciembre.
    seedExpense({
      id: 'gasto-noviembre',
      tripId: 'noviembre',
      date: '',
      concept: 'Peaje noviembre',
      amount: 7000,
      category: 'toll',
    }),
    // Gasto general de enero: queda fuera.
    seedExpense({
      id: 'gasto-enero',
      tripId: null,
      date: '2027-01-01',
      concept: 'Permiso',
      amount: 20000,
      category: 'other',
    }),
  ])

  await page.goto('/gastos')

  const summary = page.getByRole('complementary', { name: 'Resumen mensual' })
  await expect(summary).toBeVisible()

  // Cargas de diciembre: 138.000 + 7.600 = 145.600; litros 80 + 40 + 15 = 135 L.
  // Gastos combustible del mes: 8.000 (hereda 10-12) + 1.000 = 9.000.
  // Peajes y otros del mes: 18.400 (hereda 10-12) + 9.500 = 27.900.
  // Total gastado: 145.600 + 9.000 + 27.900 = 182.500.
  // Abonos de fletes de diciembre: 300.000 + 130.000 + 50.000 = 480.000.
  await expect(summary.getByText('Total gastado este mes', { exact: true })).toBeVisible()
  await expect(summary.getByText('$182.500', { exact: true })).toBeVisible()
  await expect(summary.getByText('Abonos recibidos: $480.000', { exact: true })).toBeVisible()
  await expect(summary.getByText('Combustible (135 L)', { exact: true })).toBeVisible()
  await expect(summary.getByText('$154.600', { exact: true })).toBeVisible()
  await expect(summary.getByText('Peajes y otros', { exact: true })).toBeVisible()
  await expect(summary.getByText('$27.900', { exact: true })).toBeVisible()

  // Los bordes excluidos no contaminan los importes del mes.
  for (const excluded of ['$999.999', '$888.888', '$430.000', 'Combustible (250 L)']) {
    await expect(summary.getByText(excluded, { exact: true })).toHaveCount(0)
  }

  // El subtítulo de escritorio usa el período dinámico en es-CL.
  await expect(
    page.getByText(
      'Resumen de combustible, peajes y otros gastos asociados a tus fletes de diciembre de 2026.',
      { exact: true },
    ),
  ).toBeVisible()
})

test('los chips filtran los movimientos por categoría y marcan aria-pressed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(
    page,
    [
      seedTrip({
        id: 'flete-a',
        date: '2026-12-10',
        origin: 'Santiago',
        destination: 'Temuco',
        fuelLoads: [{ id: 'carga-a', odometer: 120100, liters: 95, amount: 102600 }],
      }),
    ],
    [
      seedExpense({
        id: 'gasto-combustible',
        date: '2026-12-11',
        concept: 'Bencina bidón',
        amount: 8000,
        category: 'fuel',
      }),
      seedExpense({
        id: 'gasto-peaje',
        tripId: 'flete-a',
        date: '',
        concept: 'Peaje Angostura',
        amount: 18400,
        category: 'toll',
      }),
      seedExpense({
        id: 'gasto-otros',
        date: '2026-12-12',
        concept: 'Colación',
        amount: 9500,
        category: 'other',
      }),
    ],
  )

  await page.goto('/gastos')
  const rows = movementRows(page)
  await expect(rows).toHaveCount(4)

  const filters = page.getByRole('group', { name: 'Filtrar gastos' })
  const labels = ['Todos', 'Combustible', 'Peajes', 'Otros'] as const
  const chips = labels.map((label) => filters.getByRole('button', { name: label, exact: true }))
  const [allChip, fuelChip, tollChip, otherChip] = chips as [
    Locator,
    Locator,
    Locator,
    Locator,
  ]

  for (const [index, label] of labels.entries()) {
    const chip = chips[index]
    if (chip === undefined) throw new Error(`falta el chip ${label}`)
    await expect(chip, `chip «${label}» visible`).toBeVisible()
    const box = await boxOf(chip)
    expect(box.height, `chip «${label}» de 48 px`).toBeGreaterThanOrEqual(48)
  }

  await expect(allChip).toHaveAttribute('aria-pressed', 'true')
  for (const chip of [fuelChip, tollChip, otherChip]) {
    await expect(chip).toHaveAttribute('aria-pressed', 'false')
  }

  await fuelChip.click()
  await expect(fuelChip).toHaveAttribute('aria-pressed', 'true')
  await expect(allChip).toHaveAttribute('aria-pressed', 'false')
  await expect(rows).toHaveCount(2)
  await expect(rows.filter({ hasText: 'Diésel' })).toHaveCount(1)
  await expect(rows.filter({ hasText: 'Bencina bidón' })).toHaveCount(1)
  await expect(rows.filter({ hasText: 'Peaje Angostura' })).toHaveCount(0)
  await expect(rows.filter({ hasText: 'Colación' })).toHaveCount(0)

  await tollChip.click()
  await expect(tollChip).toHaveAttribute('aria-pressed', 'true')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Peaje Angostura')

  await otherChip.click()
  await expect(otherChip).toHaveAttribute('aria-pressed', 'true')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Colación')

  await allChip.click()
  await expect(rows).toHaveCount(4)
})

test('un filtro sin coincidencias muestra un estado vacío accesible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(page, [
    seedTrip({
      id: 'flete-a',
      date: '2026-12-10',
      origin: 'Santiago',
      destination: 'Temuco',
      fuelLoads: [{ id: 'carga-a', odometer: 120100, liters: 95, amount: 102600 }],
    }),
  ])
  await page.goto('/gastos')

  await expect(movementRows(page)).toHaveCount(1)
  await page
    .getByRole('group', { name: 'Filtrar gastos' })
    .getByRole('button', { name: 'Peajes', exact: true })
    .click()

  await expect(movementRows(page)).toHaveCount(0)
  const empty = page.getByRole('status')
  await expect(empty).toBeVisible()
  await expect(empty).toHaveText('No hay movimientos que coincidan con este filtro.')
})

test('los movimientos se ordenan por fecha y muestran título, metadatos, iconos, Por revisar y fecha móvil/escritorio', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedStorage(
    page,
    [
      seedTrip({
        id: 'flete-a',
        date: '2026-12-10',
        origin: 'Santiago',
        destination: 'Temuco',
        fuelLoads: [{ id: 'carga-a', odometer: 120100, liters: 95, amount: 102600 }],
      }),
      seedTrip({
        id: 'flete-b',
        date: '2026-12-05',
        origin: 'Valparaíso',
        destination: 'Santiago',
        fuelLoads: [{ id: 'carga-b', odometer: 120200, liters: 40, amount: 43000 }],
      }),
    ],
    [
      seedExpense({
        id: 'gasto-peaje',
        tripId: 'flete-a',
        date: '',
        concept: 'Peaje Angostura',
        amount: 18400,
        category: 'toll',
        needsReview: true,
      }),
      seedExpense({
        id: 'gasto-colacion',
        tripId: null,
        date: '2026-12-12',
        concept: 'Colación San Fernando',
        amount: 9500,
        category: 'other',
      }),
    ],
  )

  await page.goto('/gastos')
  const rows = movementRows(page)
  await expect(rows).toHaveCount(4)

  // 1: gasto sin flete del 12-12, sin ruta ni Por revisar; icono de otros gastos.
  const colacion = rows.nth(0)
  await expect(colacion.getByRole('button')).toBeVisible()
  await expect(colacion.getByText('Colación San Fernando', { exact: true })).toBeVisible()
  await expect(colacion.getByText('12-12-2026', { exact: true })).toBeVisible()
  await expect(colacion.getByText('$9.500', { exact: true })).toBeVisible()
  await expect(colacion.locator('i.pi-receipt')).toBeVisible()
  await expect(colacion.getByText('Por revisar', { exact: true })).toHaveCount(0)

  // 2: carga de combustible del flete A (empate 10-12 antes que el gasto).
  const fuelA = rows.nth(1)
  await expect(fuelA.getByRole('link')).toBeVisible()
  await expect(fuelA.getByText('Diésel', { exact: true })).toBeVisible()
  await expect(
    fuelA.getByText('10-12-2026 · Santiago → Temuco · 95 L', { exact: true }),
  ).toBeVisible()
  await expect(fuelA.getByText('$102.600', { exact: true })).toBeVisible()
  await expect(fuelA.locator('i.pi-bolt')).toBeVisible()

  // 3: peaje con fecha heredada del flete A y marca «Por revisar» en color de aviso.
  const peaje = rows.nth(2)
  await expect(peaje.getByRole('button')).toBeVisible()
  await expect(peaje.getByText('Peaje Angostura', { exact: true })).toBeVisible()
  const peajeMeta = peaje.getByText('10-12-2026 · Santiago → Temuco · Por revisar', {
    exact: true,
  })
  await expect(peajeMeta).toBeVisible()
  await expect(peajeMeta).toHaveClass(/text-amber-700/)
  await expect(peaje.getByText('$18.400', { exact: true })).toBeVisible()
  await expect(peaje.locator('i.pi-ticket')).toBeVisible()

  // 4: carga del flete B del 05-12.
  const fuelB = rows.nth(3)
  await expect(fuelB.getByText('Diésel', { exact: true })).toBeVisible()
  await expect(
    fuelB.getByText('05-12-2026 · Valparaíso → Santiago · 40 L', { exact: true }),
  ).toBeVisible()
  await expect(fuelB.getByText('$43.000', { exact: true })).toBeVisible()

  // En móvil las fechas de la lista usan DD-MM.
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(rows.nth(0).getByText('12-12', { exact: true })).toBeVisible()
  await expect(rows.nth(1).getByText('10-12 · Santiago → Temuco · 95 L', { exact: true })).toBeVisible()
  await expect(
    rows.nth(2).getByText('10-12 · Santiago → Temuco · Por revisar', { exact: true }),
  ).toBeVisible()
  await expect(rows.nth(3).getByText('05-12 · Valparaíso → Santiago · 40 L', { exact: true })).toBeVisible()
})

test('una fila de combustible abre el flete asociado con teclado', async ({ page }) => {
  await seedStorage(page, [
    seedTrip({
      id: 'flete-combustible',
      date: '2026-12-10',
      origin: 'Santiago',
      destination: 'Temuco',
      fuelLoads: [{ id: 'carga-a', odometer: 120100, liters: 95, amount: 102600 }],
    }),
  ])
  await page.goto('/gastos')

  const fuelRow = movementRows(page).getByRole('link', { name: /Diésel/ })
  await expect(fuelRow).toBeVisible()
  await fuelRow.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL('/fletes/flete-combustible/editar')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar flete')
})

test('crear un gasto con Sin flete conserva los defaults y no guarda filas vacías', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(page, [seedTrip({ id: 'flete-a', date: '2026-12-10' })])
  await page.goto('/gastos')

  const action = page.getByRole('button', { name: 'Anotar gasto en flete' })
  await expect(action).toBeVisible()

  // Guardar un alta vacía no crea ninguna fila.
  await action.click()
  let dialog = page.getByRole('dialog', { name: 'Anotar gasto en flete' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Flete', { exact: true }).locator('option')).toHaveText([
    'Sin flete',
    'Flete del 10 de diciembre de 2026',
  ])
  await expect(dialog.getByLabel('Flete', { exact: true })).toHaveValue('')
  await expect(dialog.getByLabel('Categoría del gasto', { exact: true }).locator('option')).toHaveText([
    'Combustible',
    'Peajes',
    'Otros',
  ])
  await expect(dialog.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('other')
  await expect(dialog.getByLabel('Por revisar', { exact: true })).not.toBeChecked()

  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeHidden()
  await expect(movementRows(page)).toHaveCount(0)

  // Escape cierra sin guardar.
  await action.click()
  dialog = page.getByRole('dialog', { name: 'Anotar gasto en flete' })
  await dialog.getByLabel('Concepto del gasto', { exact: true }).fill('No guardar')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(movementRows(page)).toHaveCount(0)

  // Cancelar tampoco guarda.
  await action.click()
  dialog = page.getByRole('dialog', { name: 'Anotar gasto en flete' })
  await dialog.getByLabel('Concepto del gasto', { exact: true }).fill('No guardar 2')
  await dialog.getByRole('button', { name: 'Cancelar' }).click()
  await expect(dialog).toBeHidden()
  await expect(movementRows(page)).toHaveCount(0)

  // Un clic en el fondo cancela el modal.
  await action.click()
  dialog = page.getByRole('dialog', { name: 'Anotar gasto en flete' })
  await dialog.getByLabel('Concepto del gasto', { exact: true }).fill('No guardar 3')
  await page.mouse.click(5, 5)
  await expect(dialog).toBeHidden()
  await expect(movementRows(page)).toHaveCount(0)

  // Alta válida sin flete: defaults `other` y `needsReview=false`.
  await action.click()
  dialog = page.getByRole('dialog', { name: 'Anotar gasto en flete' })
  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill('2026-12-14')
  await dialog.getByLabel('Concepto del gasto', { exact: true }).fill('Peaje')
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')
  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeHidden()

  const rows = movementRows(page)
  await expect(rows).toHaveCount(1)
  const row = rows.first()
  await expect(row.getByText('Peaje', { exact: true })).toBeVisible()
  await expect(row.getByText('14-12', { exact: true })).toBeVisible()
  await expect(row.getByText('$4.000', { exact: true })).toBeVisible()
  await expect(row.locator('i.pi-receipt')).toBeVisible()

  // Al reabrir persiste con categoría `other` y sin revisión, y sin flete.
  await page.reload()
  await expect(movementRows(page)).toHaveCount(1)
  const edit = await openExpenseEdit(page, 'Peaje')
  await expect(edit.getByLabel('Flete', { exact: true })).toHaveValue('')
  await expect(edit.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('other')
  await expect(edit.getByLabel('Por revisar', { exact: true })).not.toBeChecked()
  await expect(edit.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('2026-12-14')
  await expect(edit.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Peaje')
  await expect(edit.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4.000')
})

test('crear un gasto con Flete hereda la fecha del viaje y editarlo conserva la relación', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedStorage(page, [
    seedTrip({
      id: 'flete-a',
      date: '2026-12-10',
      origin: 'Santiago',
      destination: 'Temuco',
    }),
  ])
  await page.goto('/gastos')

  await page.getByRole('button', { name: 'Anotar gasto en flete' }).click()
  let dialog = page.getByRole('dialog', { name: 'Anotar gasto en flete' })
  await dialog
    .getByLabel('Flete', { exact: true })
    .selectOption({ label: 'Flete del 10 de diciembre de 2026' })

  // La fecha vacía del gasto sigue la del flete mientras el viaje está elegido.
  await expect(dialog.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('2026-12-10')
  await dialog.getByLabel('Concepto del gasto', { exact: true }).fill('Peaje')
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')
  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeHidden()

  const rows = movementRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first().getByText('Peaje', { exact: true })).toBeVisible()
  await expect(
    rows.first().getByText('10-12-2026 · Santiago → Temuco', { exact: true }),
  ).toBeVisible()

  // El gasto quedó asociado al flete y se ve en su editor.
  await page.goto('/fletes/flete-a/editar')
  const tripGroup = page.getByRole('group', { name: 'Gasto 1', exact: true })
  await expect(tripGroup.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Peaje')
  await expect(tripGroup.getByText('Gasto 1 · 10-12-2026', { exact: true })).toBeVisible()

  // Quitarle el flete deja la fecha vacía: vuelve a no tener fecha efectiva.
  await page.goto('/gastos')
  dialog = await openExpenseEdit(page, 'Peaje')
  await expect(dialog.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('2026-12-10')
  await dialog.getByLabel('Flete', { exact: true }).selectOption({ label: 'Sin flete' })
  await expect(dialog.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('')
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(dialog).toBeHidden()

  await expect(
    movementRows(page).getByText('10-12-2026 · Santiago → Temuco', { exact: true }),
  ).toHaveCount(0)

  // Escribir una fecha propia y volver a asignar el flete la conserva por sobre la del viaje.
  dialog = await openExpenseEdit(page, 'Peaje')
  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill('2026-12-18')
  await dialog
    .getByLabel('Flete', { exact: true })
    .selectOption({ label: 'Flete del 10 de diciembre de 2026' })
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(dialog).toBeHidden()

  await expect(
    movementRows(page).getByText('18-12-2026 · Santiago → Temuco', { exact: true }),
  ).toBeVisible()
  await page.reload()
  await expect(
    movementRows(page).getByText('18-12-2026 · Santiago → Temuco', { exact: true }),
  ).toBeVisible()
})

test('editar categoría y Por revisar desde la fila persiste al recargar', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedStorage(
    page,
    [],
    [
      seedExpense({
        id: 'gasto-editable',
        tripId: null,
        date: '2026-12-14',
        concept: 'Peaje',
        amount: 18400,
        category: 'toll',
        needsReview: false,
      }),
    ],
  )
  await page.goto('/gastos')

  let rows = movementRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first().locator('i.pi-ticket')).toBeVisible()
  await expect(rows.first().getByText('14-12-2026', { exact: true })).toBeVisible()

  // Se abre por teclado, sin conflictos de controles anidados.
  const rowButton = rows.first().getByRole('button')
  await rowButton.focus()
  await page.keyboard.press('Enter')
  let dialog = page.getByRole('dialog', { name: 'Editar gasto' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('toll')
  await expect(dialog.getByLabel('Por revisar', { exact: true })).not.toBeChecked()

  await dialog.getByLabel('Concepto del gasto', { exact: true }).fill('Estacionamiento')
  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill('2026-12-16')
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('13500')
  await dialog
    .getByLabel('Categoría del gasto', { exact: true })
    .selectOption({ label: 'Otros' })
  await dialog.getByLabel('Por revisar', { exact: true }).check()
  await dialog.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(dialog).toBeHidden()

  rows = movementRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first().getByText('Estacionamiento', { exact: true })).toBeVisible()
  const meta = rows.first().getByText('16-12-2026 · Por revisar', { exact: true })
  await expect(meta).toBeVisible()
  await expect(meta).toHaveClass(/text-amber-700/)
  await expect(rows.first().locator('i.pi-receipt')).toBeVisible()
  await expect(rows.first().getByText('$13.500', { exact: true })).toBeVisible()

  // Sobrevive a la recarga y se puede volver a abrir con los valores guardados.
  await page.reload()
  rows = movementRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first().getByText('Estacionamiento', { exact: true })).toBeVisible()
  await expect(rows.first().getByText('16-12-2026 · Por revisar', { exact: true })).toBeVisible()
  dialog = await openExpenseEdit(page, 'Estacionamiento')
  await expect(dialog.getByLabel('Categoría del gasto', { exact: true })).toHaveValue('other')
  await expect(dialog.getByLabel('Por revisar', { exact: true })).toBeChecked()
})

test('eliminar un gasto desde el modal pide ConfirmDialog con Cancelar, Escape y fondo', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedStorage(
    page,
    [],
    [
      seedExpense({
        id: 'gasto-1',
        date: '2026-12-14',
        concept: 'Peaje',
        amount: 4000,
        category: 'toll',
      }),
      seedExpense({
        id: 'gasto-2',
        date: '2026-12-10',
        concept: 'Estacionamiento',
        amount: 12000,
        category: 'other',
      }),
    ],
  )
  await page.goto('/gastos')

  const rows = movementRows(page)
  await expect(rows).toHaveCount(2)

  const requestDelete = async () => {
    const dialog = await openExpenseEdit(page, 'Estacionamiento')
    await dialog.getByRole('button', { name: 'Eliminar gasto' }).click()
    await expect(dialog).toBeHidden()
    const confirmation = page.getByRole('dialog', { name: '¿Eliminar gasto «Estacionamiento»?' })
    await expect(confirmation).toBeVisible()
    await expect(confirmation).toHaveAccessibleDescription(
      'Se quita de la lista de gastos y deja de aparecer en su flete, si tiene uno. Los demás gastos y los viajes quedan como están.',
    )
    return confirmation
  }

  // Cancelar no borra.
  let confirmation = await requestDelete()
  await confirmation.getByRole('button', { name: 'Cancelar' }).click()
  await expect(confirmation).toBeHidden()
  await expect(rows).toHaveCount(2)

  // Escape no borra.
  confirmation = await requestDelete()
  await page.keyboard.press('Escape')
  await expect(confirmation).toBeHidden()
  await expect(rows).toHaveCount(2)

  // Clic en el fondo no borra.
  confirmation = await requestDelete()
  await page.mouse.click(5, 5)
  await expect(confirmation).toBeHidden()
  await expect(rows).toHaveCount(2)

  // Confirmar borra solo ese gasto y persiste sin recargar.
  confirmation = await requestDelete()
  await confirmation.getByRole('button', { name: 'Sí, eliminar gasto' }).click()
  await expect(confirmation).toBeHidden()
  await expect(rows).toHaveCount(1)
  await expect(rows.first().getByText('Peaje', { exact: true })).toBeVisible()

  await page.reload()
  await expect(movementRows(page)).toHaveCount(1)
  await expect(movementRows(page).first().getByText('Peaje', { exact: true })).toBeVisible()
})

test('los límites y validaciones conservan el texto tecleado y no crean montos inválidos', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedStorage(page, [])
  await page.goto('/gastos')

  await page.getByRole('button', { name: 'Anotar gasto en flete' }).click()
  const dialog = page.getByRole('dialog', { name: 'Anotar gasto en flete' })
  await expect(dialog).toBeVisible()

  const concept = dialog.getByLabel('Concepto del gasto', { exact: true })
  await expect(concept).toHaveAttribute('maxlength', '120')
  await concept.pressSequentially('x'.repeat(130))
  await expect(concept, 'el concepto se corta en el tope de 120').toHaveValue('x'.repeat(120))
  await concept.fill('Peaje válido')

  const amount = dialog.getByLabel('Monto del gasto (CLP)', { exact: true })
  await amount.pressSequentially('12,5,5')
  await expect(amount, 'el monto inválido conserva lo tecleado mientras se edita').toHaveValue(
    '12,5,5',
  )

  await dialog.getByLabel('Fecha del gasto', { exact: true }).fill('2026-12-14')
  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeHidden()

  // Un monto inválido no se convierte en número: queda por completar, no en cero.
  const rows = movementRows(page)
  await expect(rows).toHaveCount(1)
  await expect(rows.first().getByText('Peaje válido', { exact: true })).toBeVisible()
  await expect(rows.first().getByText('Por completar', { exact: true })).toBeVisible()
  await expect(rows.first().getByText('$0', { exact: true })).toHaveCount(0)

  await page.reload()
  const edit = await openExpenseEdit(page, 'Peaje válido')
  await expect(edit.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('')
  await expect(edit.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveAttribute(
    'placeholder',
    'Por completar',
  )
})

test('en móvil la cabecera fija, volver, chips y acción fija cumplen 48 px y navegan', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const manyExpenses = Array.from({ length: 10 }, (_, index) =>
    seedExpense({
      id: `gasto-${index}`,
      date: `2026-12-${String(index + 1).padStart(2, '0')}`,
      concept: `Gasto ${index + 1}`,
      amount: 1000 + index,
      category: 'other',
    }),
  )
  await seedStorage(page, [], manyExpenses)
  await page.goto('/gastos')

  await expect(page.getByRole('heading', { level: 1, name: 'Mis gastos' })).toBeVisible()
  await expect(page.getByText('10 registros', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Diciembre 2026', { exact: true })).toBeVisible()

  const back = page.getByRole('button', { name: 'Volver atrás' })
  await expect(back).toBeVisible()
  await expect(back).toHaveAttribute('type', 'button')
  const backBox = await boxOf(back)
  expect(backBox.width).toBeGreaterThanOrEqual(48)
  expect(backBox.height).toBeGreaterThanOrEqual(48)

  const fixedAction = page.getByRole('button', { name: 'Anotar gasto en flete' })
  await expect(fixedAction).toBeVisible()
  const actionBox = await boxOf(fixedAction)
  expect(actionBox.height).toBeGreaterThanOrEqual(48)
  expect(actionBox.width).toBeGreaterThan(300)
  expect(actionBox.y + actionBox.height).toBeGreaterThan(844 - 60)

  // La cabecera queda fija al hacer scroll.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  const backAfterScroll = await boxOf(back)
  expect(backAfterScroll.y).toBeGreaterThanOrEqual(0)
  expect(backAfterScroll.y).toBeLessThan(100)

  // La acción fija abre el modal de alta.
  await fixedAction.click()
  await expect(page.getByRole('dialog', { name: 'Anotar gasto en flete' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()

  // Volver navega al inicio.
  await back.click()
  await expect(page).toHaveURL('/')
})

test('en escritorio la cabecera muestra el período dinámico y la acción principal', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedStorage(
    page,
    [
      seedTrip({
        id: 'flete-a',
        date: '2026-12-10',
        origin: 'Santiago',
        destination: 'Temuco',
        fuelLoads: [{ id: 'carga-a', odometer: 120100, liters: 95, amount: 102600 }],
      }),
    ],
    [
      seedExpense({
        id: 'gasto-colacion',
        date: '2026-12-12',
        concept: 'Colación San Fernando',
        amount: 9500,
        category: 'other',
      }),
    ],
  )
  await page.goto('/gastos')

  await expect(page.getByRole('heading', { level: 1, name: 'Mis gastos' })).toBeVisible()
  await expect(
    page.getByText(
      'Resumen de combustible, peajes y otros gastos asociados a tus fletes de diciembre de 2026.',
      { exact: true },
    ),
  ).toBeVisible()

  const action = page.getByRole('button', { name: 'Anotar gasto en flete' })
  await expect(action).toBeVisible()
  const actionBox = await boxOf(action)
  expect(actionBox.height).toBeGreaterThanOrEqual(48)
  await expect(page.getByRole('button', { name: 'Volver atrás' })).toBeHidden()
  await expect(page.locator('footer')).toBeHidden()

  // En escritorio el resumen va a la izquierda y la lista a la derecha.
  const summary = page.getByRole('complementary', { name: 'Resumen mensual' })
  const detail = page.getByRole('region', { name: 'Detalle de gastos' })
  const summaryBox = await boxOf(summary)
  const detailBox = await boxOf(detail)
  expect(detailBox.x).toBeGreaterThan(summaryBox.x)
  expect(Math.abs(detailBox.y - summaryBox.y)).toBeLessThan(40)

  await action.click()
  await expect(page.getByRole('dialog', { name: 'Anotar gasto en flete' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
})
