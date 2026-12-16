import { expect, test, type Page } from '@playwright/test'

/**
 * T6 — Nuevo/Editar flete con registros (S2, S4, S5, S9, S10).
 *
 * Cubre las tarjetas expandidas con su total monetario en el encabezado (montos nulos suman
 * cero), las etiquetas móviles del mockup 3b, las filas condensadas de escritorio con título
 * `Gasto/Abono N · DD-MM-YYYY` y sus `aria-label`, los botones de agregar por breakpoint y las
 * fechas de solo lectura que siguen la fecha del flete cuando están vacías sin pisar una fecha
 * guardada. El reloj se fija en diciembre de 2026 para que cualquier fecha visible sea estable.
 */

const tripsKey = 'mi-cuaderno-de-ruta.fletes.v1'
const expensesKey = 'mi-cuaderno-de-ruta.gastos.v1'
const fixedNow = new Date(2026, 11, 15, 12, 0, 0)

type SeedTrip = ReturnType<typeof seedTrip>

function seedTrip(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'con-registros',
    updatedAt: '',
    date: '2026-12-15',
    guide: '4825',
    origin: 'Maipú',
    destination: 'Rancagua',
    product: 'ca-24 Asfalto',
    weight: 18500,
    startOdometer: 148320,
    endOdometer: null,
    fuelLoads: [],
    departure: '07:30',
    arrival: '',
    notes: '',
    advances: [],
    expenses: [],
    ...overrides,
  }
}

function seedExpense(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'gasto',
    tripId: 'con-registros',
    date: '',
    concept: 'Peaje',
    amount: null,
    category: 'toll',
    needsReview: false,
    ...overrides,
  }
}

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

const main = (page: Page) => page.getByRole('main')

/** La tarjeta de una sección del formulario, ubicada por su encabezado. */
const card = (page: Page, title: string) =>
  main(page)
    .getByRole('heading', { level: 2, name: title })
    .locator('xpath=ancestor::section[1]')

const group = (page: Page, name: string) =>
  page.getByRole('group', { name, exact: true })

test('en móvil las tarjetas con registros muestran totales, etiquetas del mockup y fechas readonly', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(
    page,
    [
      seedTrip({
        fuelLoads: [
          { id: 'carga-1', odometer: 148410, liters: 95, amount: 102600 },
          { id: 'carga-2', odometer: null, liters: null, amount: null },
        ],
        advances: [
          { id: 'abono-1', date: '', concept: 'Peaje y petróleo', amount: 150000 },
          { id: 'abono-2', date: '', concept: 'Sin monto', amount: null },
        ],
      }),
    ],
    [
      seedExpense({
        id: 'gasto-1',
        date: '',
        concept: 'Peaje Angostura',
        amount: 18400,
      }),
      seedExpense({
        id: 'gasto-2',
        date: '',
        concept: 'Estacionamiento',
        amount: null,
      }),
    ],
  )

  await page.goto('/fletes/con-registros/editar')

  await expect(main(page).getByRole('heading', { name: 'Registros del flete' })).toBeVisible()
  for (const heading of ['Combustible y odómetro', 'Gastos del flete', 'Abonos']) {
    await expect(main(page).getByRole('heading', { level: 2, name: heading })).toBeVisible()
  }

  // Los montos nulos suman cero: 102.600 + 0, 18.400 + 0 y 150.000 + 0.
  const fuelCard = card(page, 'Combustible y odómetro')
  await expect(fuelCard.getByText('$102.600', { exact: true })).toBeVisible()
  const expensesCard = card(page, 'Gastos del flete')
  await expect(expensesCard.getByText('$18.400', { exact: true })).toBeVisible()
  const advancesCard = card(page, 'Abonos')
  await expect(advancesCard.getByText('$150.000', { exact: true })).toBeVisible()

  const load = group(page, 'Carga 1')
  await expect(load.getByLabel('Odómetro carga (km)', { exact: true })).toHaveValue('148.410')
  await expect(load.getByLabel('Litros', { exact: true })).toHaveValue('95')
  await expect(load.getByLabel('Monto de combustible (CLP)', { exact: true })).toHaveValue(
    '102.600',
  )
  await expect(load.getByRole('button', { name: 'Eliminar carga 1', exact: true })).toBeVisible()
  await expect(
    fuelCard.getByRole('button', { name: 'Agregar otra carga', exact: true }),
  ).toBeVisible()

  const expense = group(page, 'Gasto 1')
  const expenseDate = expense.getByLabel('Fecha del gasto', { exact: true })
  await expect(expenseDate).toHaveValue('15-12-2026')
  await expect(expenseDate).toHaveAttribute('readonly', '')
  await expect(expense.getByText('Concepto', { exact: true })).toBeVisible()
  await expect(expense.getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    'Peaje Angostura',
  )
  await expect(expense.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('18.400')
  await expect(expense.getByRole('button', { name: 'Eliminar gasto 1', exact: true })).toBeVisible()
  await expect(
    group(page, 'Gasto 2').getByLabel('Monto del gasto (CLP)', { exact: true }),
  ).toHaveValue('')

  const advance = group(page, 'Abono 1')
  const advanceDate = advance.getByLabel('Fecha del abono', { exact: true })
  await expect(advanceDate).toHaveValue('15-12-2026')
  await expect(advanceDate).toHaveAttribute('readonly', '')
  await expect(advance.getByText('Concepto', { exact: true })).toBeVisible()
  await expect(advance.getByLabel('Concepto del abono', { exact: true })).toHaveValue(
    'Peaje y petróleo',
  )
  await expect(advance.getByLabel('Monto recibido (CLP)', { exact: true })).toHaveValue('150.000')
  await expect(advance.getByRole('button', { name: 'Eliminar abono 1', exact: true })).toBeVisible()
  await expect(
    advancesCard.getByRole('button', { name: 'Agregar otro abono', exact: true }),
  ).toBeVisible()
  await expect(
    expensesCard.getByRole('button', { name: 'Agregar otro gasto', exact: true }),
  ).toBeVisible()

  // En móvil no se muestran los textos de escritorio.
  await expect(main(page).getByRole('button', { name: 'Agregar gasto', exact: true })).toHaveCount(0)
  await expect(main(page).getByRole('button', { name: 'Agregar abono', exact: true })).toHaveCount(0)
})

test('el total de cada sección se actualiza al agregar y quitar filas', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(page, [])
  await page.goto('/fletes/nuevo')

  await main(page).getByRole('button', { name: '+ Gasto', exact: true }).click()
  const expensesCard = card(page, 'Gastos del flete')
  await expect(expensesCard.getByText('$0', { exact: true })).toBeVisible()

  const first = group(page, 'Gasto 1')
  await first.getByLabel('Concepto del gasto', { exact: true }).fill('Peaje')
  await first.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('4000')
  await expect(expensesCard.getByText('$4.000', { exact: true })).toBeVisible()

  await main(page).getByRole('button', { name: 'Agregar otro gasto', exact: true }).click()
  const second = group(page, 'Gasto 2')
  await second.getByLabel('Concepto del gasto', { exact: true }).fill('Estacionamiento')
  await second.getByLabel('Monto del gasto (CLP)', { exact: true }).fill('12000')
  await expect(expensesCard.getByText('$16.000', { exact: true })).toBeVisible()

  await second.getByRole('button', { name: 'Eliminar gasto 2', exact: true }).click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Sí, eliminar gasto', exact: true })
    .click()
  await expect(expensesCard.getByText('$4.000', { exact: true })).toBeVisible()

  // Combustible y Abonos también muestran y actualizan su total.
  const fuelCard = card(page, 'Combustible y odómetro')
  await expect(fuelCard.getByText('$0', { exact: true })).toBeVisible()
  const load = group(page, 'Carga 1')
  await load.getByLabel('Odómetro carga (km)', { exact: true }).fill('148410')
  await load.getByLabel('Litros', { exact: true }).fill('95')
  await load.getByLabel('Monto de combustible (CLP)', { exact: true }).fill('95000')
  await expect(fuelCard.getByText('$95.000', { exact: true })).toBeVisible()

  const advancesCard = card(page, 'Abonos')
  await expect(advancesCard.getByText('$0', { exact: true })).toBeVisible()
  const advance = group(page, 'Abono 1')
  await advance.getByLabel('Concepto del abono', { exact: true }).fill('Abono')
  await advance.getByLabel('Monto recibido (CLP)', { exact: true }).fill('150000')
  await expect(advancesCard.getByText('$150.000', { exact: true })).toBeVisible()
})

test('en escritorio las filas de Gasto y Abono son condensadas con título, aria-label y fecha cómoda', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedStorage(
    page,
    [
      seedTrip({
        fuelLoads: [{ id: 'carga-1', odometer: 148410, liters: 95, amount: 102600 }],
        advances: [
          { id: 'abono-1', date: '', concept: 'Peaje y petróleo', amount: 150000 },
          { id: 'abono-2', date: '2026-12-13', concept: 'Alimentación', amount: 40000 },
        ],
      }),
    ],
    [
      seedExpense({ id: 'gasto-1', date: '', concept: 'Peaje Angostura', amount: 18400 }),
      seedExpense({ id: 'gasto-2', date: '2026-12-10', concept: 'Estacionamiento', amount: 12000 }),
    ],
  )

  await page.goto('/fletes/con-registros/editar')

  await expect(card(page, 'Combustible y odómetro').getByText('$102.600', { exact: true })).toBeVisible()
  await expect(card(page, 'Gastos del flete').getByText('$30.400', { exact: true })).toBeVisible()
  await expect(card(page, 'Abonos').getByText('$190.000', { exact: true })).toBeVisible()

  const firstExpense = group(page, 'Gasto 1')
  await expect(firstExpense.getByText('Gasto 1 · 15-12-2026', { exact: true })).toBeVisible()
  const deleteExpense = firstExpense.getByRole('button', { name: 'Eliminar gasto 1', exact: true })
  await expect(deleteExpense).toHaveAttribute('aria-label', 'Eliminar gasto 1')
  const concept = firstExpense.getByLabel('Concepto del gasto', { exact: true })
  await expect(concept).toHaveValue('Peaje Angostura')
  await expect(concept).toHaveAttribute('aria-label', 'Concepto del gasto')
  const expenseAmount = firstExpense.getByLabel('Monto del gasto', { exact: true })
  await expect(expenseAmount).toHaveValue('18.400')
  await expect(expenseAmount).toHaveAttribute('aria-label', 'Monto del gasto')
  await expect(firstExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveCount(0)

  const secondExpense = group(page, 'Gasto 2')
  await expect(secondExpense.getByText('Gasto 2 · 10-12-2026', { exact: true })).toBeVisible()
  await expect(secondExpense.getByLabel('Monto del gasto', { exact: true })).toHaveValue('12.000')

  const firstAdvance = group(page, 'Abono 1')
  await expect(firstAdvance.getByText('Abono 1 · 15-12-2026', { exact: true })).toBeVisible()
  const deleteAdvance = firstAdvance.getByRole('button', { name: 'Eliminar abono 1', exact: true })
  await expect(deleteAdvance).toHaveAttribute('aria-label', 'Eliminar abono 1')
  const advanceConcept = firstAdvance.getByLabel('Concepto del abono', { exact: true })
  await expect(advanceConcept).toHaveValue('Peaje y petróleo')
  await expect(advanceConcept).toHaveAttribute('aria-label', 'Concepto del abono')
  const received = firstAdvance.getByLabel('Monto recibido', { exact: true })
  await expect(received).toHaveValue('150.000')
  await expect(received).toHaveAttribute('aria-label', 'Monto recibido')
  await expect(firstAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveCount(0)

  const secondAdvance = group(page, 'Abono 2')
  await expect(secondAdvance.getByText('Abono 2 · 13-12-2026', { exact: true })).toBeVisible()
  await expect(secondAdvance.getByLabel('Monto recibido', { exact: true })).toHaveValue('40.000')

  // Los botones de escritorio usan los textos condensados del mockup.
  await expect(main(page).getByRole('button', { name: 'Agregar gasto', exact: true })).toBeVisible()
  await expect(main(page).getByRole('button', { name: 'Agregar abono', exact: true })).toBeVisible()
  await expect(main(page).getByRole('button', { name: 'Agregar otro gasto', exact: true })).toHaveCount(0)
  await expect(main(page).getByRole('button', { name: 'Agregar otro abono', exact: true })).toHaveCount(0)

  // La fecha del viaje actualiza el título de las filas sin fecha propia y conserva las guardadas.
  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-20')
  await expect(secondExpense.getByText('Gasto 2 · 10-12-2026', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Gasto 1 · 20-12-2026', { exact: true })).toBeVisible()
  await expect(secondAdvance.getByText('Abono 2 · 13-12-2026', { exact: true })).toBeVisible()
  await expect(main(page).getByText('Abono 1 · 20-12-2026', { exact: true })).toBeVisible()
})

test('las fechas readonly siguen la fecha del flete cuando están vacías y conservan la guardada', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedStorage(
    page,
    [
      seedTrip({
        advances: [
          { id: 'abono-1', date: '', concept: 'Abono sin fecha', amount: 150000 },
          { id: 'abono-2', date: '2026-12-13', concept: 'Abono con fecha', amount: 40000 },
        ],
      }),
    ],
    [
      seedExpense({ id: 'gasto-1', date: '', concept: 'Peaje sin fecha', amount: 18400 }),
      seedExpense({ id: 'gasto-2', date: '2026-12-10', concept: 'Estacionamiento con fecha', amount: 12000 }),
    ],
  )

  await page.goto('/fletes/con-registros/editar')

  const firstExpense = group(page, 'Gasto 1')
  const secondExpense = group(page, 'Gasto 2')
  const firstAdvance = group(page, 'Abono 1')
  const secondAdvance = group(page, 'Abono 2')

  await expect(firstExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('15-12-2026')
  await expect(secondExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('10-12-2026')
  await expect(firstAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveValue('15-12-2026')
  await expect(secondAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveValue('13-12-2026')

  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-20')

  await expect(firstExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('20-12-2026')
  await expect(secondExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('10-12-2026')
  await expect(firstAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveValue('20-12-2026')
  await expect(secondAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveValue('13-12-2026')

  // Guardar y reabrir conserva la fecha efectiva nueva y la fecha propia que ya existía.
  await main(page).getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  await expect(firstExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('20-12-2026')
  await expect(secondExpense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('10-12-2026')
  await expect(firstAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveValue('20-12-2026')
  await expect(secondAdvance.getByLabel('Fecha del abono', { exact: true })).toHaveValue('13-12-2026')
})

test('en escritorio editar y eliminar un gasto condensado guarda y borra de verdad', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seedStorage(
    page,
    [
      seedTrip({
        fuelLoads: [{ id: 'carga-1', odometer: 148410, liters: 95, amount: 102600 }],
      }),
    ],
    [seedExpense({ id: 'gasto-1', date: '', concept: 'Peaje Angostura', amount: 18400 })],
  )
  await page.goto('/fletes/con-registros/editar')

  const expensesCard = card(page, 'Gastos del flete')
  const firstExpense = group(page, 'Gasto 1')
  await expect(firstExpense.getByText('Gasto 1 · 15-12-2026', { exact: true })).toBeVisible()

  // Escritura desde la fila condensada de escritorio: concepto y monto con sus aria-label.
  await firstExpense.getByLabel('Concepto del gasto', { exact: true }).fill('Peaje Ruta 5')
  await firstExpense.getByLabel('Monto del gasto', { exact: true }).fill('20500')
  await expect(expensesCard.getByText('$20.500', { exact: true })).toBeVisible()

  await main(page).getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  const reopened = group(page, 'Gasto 1')
  await expect(reopened.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Peaje Ruta 5')
  await expect(reopened.getByLabel('Monto del gasto', { exact: true })).toHaveValue('20.500')

  // Borrado desde la fila condensada: ConfirmDialog, confirmación y total actualizado.
  await reopened.getByRole('button', { name: 'Eliminar gasto 1', exact: true }).click()
  const confirmation = page.getByRole('dialog')
  await expect(confirmation).toHaveAccessibleName('¿Eliminar Gasto 1?')
  await confirmation.getByRole('button', { name: 'Sí, eliminar gasto', exact: true }).click()
  await expect(confirmation).toBeHidden()
  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(0)
  await expect(card(page, 'Gastos del flete').getByText('$0', { exact: true })).toBeVisible()

  await main(page).getByRole('button', { name: 'Guardar avance', exact: true }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(0)
})

test('sin window.matchMedia el formulario del flete cae al layout móvil sin romperse', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    Object.defineProperty(window, 'matchMedia', { value: undefined, configurable: true })
  })
  await seedStorage(
    page,
    [seedTrip()],
    [seedExpense({ id: 'gasto-1', date: '', concept: 'Peaje', amount: 18400 })],
  )
  await page.goto('/fletes/con-registros/editar')

  // El snapshot seguro devuelve `false`: los gastos se dibujan con las etiquetas visibles de móvil.
  await expect(main(page).getByRole('heading', { name: 'Registros del flete' })).toBeVisible()
  const expense = group(page, 'Gasto 1')
  await expect(expense.getByLabel('Fecha del gasto', { exact: true })).toHaveValue('15-12-2026')
  await expect(expense.getByText('Concepto', { exact: true })).toBeVisible()
  await expect(expense.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Peaje')
  await expect(main(page).getByRole('button', { name: 'Agregar otro gasto', exact: true })).toBeVisible()
})
