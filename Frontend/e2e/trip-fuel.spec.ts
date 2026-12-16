import { expect, test, type Page } from '@playwright/test'

type FuelLoadFields = { odometer: string; liters: string; amount: string }

const fuelLoadGroup = (page: Page, position: number) =>
  page.getByRole('group', { name: `Carga ${position}` })

/** Expande la sección colapsada del acordeón antes de editar una carga nueva. */
async function expandFuel(page: Page): Promise<void> {
  await page.getByRole('heading', { name: 'Datos del flete' }).waitFor()
  const button = page.getByRole('button', { name: '+ Carga', exact: true })
  if ((await button.count()) > 0) await button.click()
}

async function fillFuelLoad(page: Page, position: number, load: FuelLoadFields): Promise<void> {
  await expandFuel(page)
  const group = fuelLoadGroup(page, position)
  await group.getByLabel('Odómetro de la carga (km)', { exact: true }).fill(load.odometer)
  await group.getByLabel('Litros', { exact: true }).fill(load.liters)
  await group.getByLabel('Monto de combustible (CLP)', { exact: true }).fill(load.amount)
}

test('guardar el odómetro inicial y final y verlos al reabrir el flete', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await expect(page).toHaveURL('/fletes/nuevo')

  await page.getByLabel('Fecha', { exact: true }).fill('2026-05-14')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await expandFuel(page)
  await page.getByLabel('Odómetro inicial (km)', { exact: true }).fill('120000')
  await page.getByLabel('Odómetro final (km)', { exact: true }).fill('120450')

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)
  await trips.first().getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  await expandFuel(page)
  await expect(page.getByLabel('Odómetro inicial (km)', { exact: true })).toHaveValue('120.000')
  await expect(page.getByLabel('Odómetro final (km)', { exact: true })).toHaveValue('120.450')
})

test('agregar dos cargas de combustible y conservar ambas al reabrir el flete', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await expect(page).toHaveURL('/fletes/nuevo')

  await page.getByLabel('Fecha', { exact: true }).fill('2026-05-14')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')

  await fillFuelLoad(page, 1, { odometer: '120100', liters: '80', amount: '95000' })
  await page.getByRole('button', { name: 'Agregar otra carga' }).click()
  await fillFuelLoad(page, 2, { odometer: '120500', liters: '120', amount: '140000' })

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)
  await trips.first().getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  await expect(page.getByRole('group', { name: /^Carga \d+$/ })).toHaveCount(2)

  const first = fuelLoadGroup(page, 1)
  await expect(first).toBeVisible()
  await expect(first.getByLabel('Odómetro de la carga (km)', { exact: true })).toHaveValue('120.100')
  await expect(first.getByLabel('Litros', { exact: true })).toHaveValue('80')
  await expect(first.getByLabel('Monto de combustible (CLP)', { exact: true })).toHaveValue('95.000')

  const second = fuelLoadGroup(page, 2)
  await expect(second).toBeVisible()
  await expect(second.getByLabel('Odómetro de la carga (km)', { exact: true })).toHaveValue('120.500')
  await expect(second.getByLabel('Litros', { exact: true })).toHaveValue('120')
  await expect(second.getByLabel('Monto de combustible (CLP)', { exact: true })).toHaveValue('140.000')
})

test('guardar una carga incompleta y verla al reabrir el flete', async ({ page }) => {
  await page.goto('/')

  await page.getByRole('main').getByRole('link', { name: 'Nuevo flete' }).click()
  await expect(page).toHaveURL('/fletes/nuevo')

  await page.getByLabel('Fecha', { exact: true }).fill('2026-05-14')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')

  await expandFuel(page)
  const completed = fuelLoadGroup(page, 1)
  await completed.getByLabel('Odómetro de la carga (km)', { exact: true }).fill('120100')
  await completed.getByLabel('Litros', { exact: true }).fill('80')

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  const trips = page.getByRole('listitem')
  await expect(trips).toHaveCount(1)
  await trips.first().getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  await expect(page.getByRole('group', { name: /^Carga \d+$/ })).toHaveCount(1)

  const reopened = fuelLoadGroup(page, 1)
  await expect(reopened).toBeVisible()
  await expect(reopened.getByLabel('Odómetro de la carga (km)', { exact: true })).toHaveValue('120.100')
  await expect(reopened.getByLabel('Litros', { exact: true })).toHaveValue('80')
  await expect(reopened.getByLabel('Monto de combustible (CLP)', { exact: true })).toHaveValue('')
})

const tripsKey = 'mi-cuaderno-de-ruta.fletes.v1'
const expensesKey = 'mi-cuaderno-de-ruta.gastos.v1'

 /** Un flete con un abono, un gasto y dos cargas de combustible, para mirar su saldo. */
const tripWithFuel = {
  id: 'flete-fuel-1',
  date: '2026-05-14',
  destination: 'Rancagua',
  advances: [{ id: 'abono-1', date: '2026-05-14', concept: 'Abono', amount: 300000 }],
  fuelLoads: [
    { id: 'carga-1', odometer: 120100, liters: 80, amount: 95000 },
    { id: 'carga-2', odometer: 120500, liters: 120, amount: 140000 },
  ],
}

const tripFuelExpense = {
  id: 'gasto-1',
  tripId: 'flete-fuel-1',
  date: '2026-05-14',
  concept: 'Peaje',
  amount: 98000,
}

test('mostrar el monto de la carga en «Combustible» sin cambiar el saldo del flete', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(
    ({ tripsKey, expensesKey, trips, expenses }) => {
      window.localStorage.setItem(tripsKey, trips)
      window.localStorage.setItem(expensesKey, expenses)
    },
    {
      tripsKey,
      expensesKey,
      trips: JSON.stringify([tripWithFuel]),
      expenses: JSON.stringify([tripFuelExpense]),
    },
  )

  await page.goto('/fletes')
  const row = page.getByRole('main').getByRole('listitem')
  await expect(row).toHaveCount(1)
  await expect(row, '$300.000 abonados menos $98.000 gastados; el combustible no resta').toContainText(
    '$202.000',
  )

  await row.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await expect(page.getByRole('heading', { name: 'Combustible' })).toBeVisible()

  const first = fuelLoadGroup(page, 1)
  await expect(first.getByLabel('Monto de combustible (CLP)', { exact: true })).toHaveValue('95.000')

  const second = fuelLoadGroup(page, 2)
  await expect(second.getByLabel('Monto de combustible (CLP)', { exact: true })).toHaveValue('140.000')
})

/** Un flete con sus dos odómetros y dos cargas completas: 600 km entre 300 L dan 2 km/L. */
const tripWithEfficiency = {
  id: 'flete-rendimiento-1',
  date: '2026-05-14',
  destination: 'Rancagua',
  startOdometer: 120000,
  endOdometer: 120600,
  fuelLoads: [
    { id: 'carga-rendimiento-1', odometer: 120100, liters: 200, amount: 190000 },
    { id: 'carga-rendimiento-2', odometer: 120500, liters: 100, amount: 95000 },
  ],
}

test('calcular km/L con la distancia y los litros de las cargas completas', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(
    ({ tripsKey, expensesKey, trips }) => {
      window.localStorage.setItem(tripsKey, trips)
      window.localStorage.setItem(expensesKey, JSON.stringify([]))
    },
    {
      tripsKey,
      expensesKey,
      trips: JSON.stringify([tripWithEfficiency]),
    },
  )

  await page.goto('/fletes')
  const row = page.getByRole('main').getByRole('listitem')
  await expect(row).toHaveCount(1)
  const cardEfficiency = row.getByLabel('Rendimiento', { exact: true })
  await expect(cardEfficiency).toBeVisible()
  await expect(cardEfficiency).toHaveText('2 km/L')
  await expect(row.getByText('no hay registro de cargas', { exact: true })).toHaveCount(0)
  await expect(row.getByText('carga incompleta', { exact: true })).toHaveCount(0)
  await row.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await expect(editor.getByRole('heading', { name: 'Combustible' })).toBeVisible()
  const efficiency = editor.getByLabel('Rendimiento', { exact: true })
  await expect(efficiency).toBeVisible()
  await expect(efficiency).toHaveText('2 km/L')
  await expect(editor.getByText('no hay registro de cargas', { exact: true })).toHaveCount(0)
  await expect(editor.getByText('carga incompleta', { exact: true })).toHaveCount(0)
})

/** El mismo viaje de 600 km, ahora con una tercera carga incompleta de 100 L sin monto. */
const tripWithIncompleteFuel = {
  ...tripWithEfficiency,
  id: 'flete-rendimiento-2',
  fuelLoads: [
    ...tripWithEfficiency.fuelLoads,
    { id: 'carga-rendimiento-3', odometer: 120400, liters: 100, amount: null },
  ],
}

test('calcular km/L aunque haya una carga incompleta y avisarla', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(
    ({ tripsKey, expensesKey, trips }) => {
      window.localStorage.setItem(tripsKey, trips)
      window.localStorage.setItem(expensesKey, JSON.stringify([]))
    },
    {
      tripsKey,
      expensesKey,
      trips: JSON.stringify([tripWithIncompleteFuel]),
    },
  )

  await page.goto('/fletes')
  const row = page.getByRole('main').getByRole('listitem')
  await expect(row).toHaveCount(1)
  const cardEfficiency = row.getByLabel('Rendimiento', { exact: true })
  await expect(cardEfficiency).toBeVisible()
  await expect(cardEfficiency).toHaveText('2 km/L')
  await expect(row.getByText('carga incompleta', { exact: true })).toBeVisible()
  await row.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await expect(editor.getByRole('group', { name: /^Carga \d+$/ })).toHaveCount(3)
  const incomplete = fuelLoadGroup(page, 3)
  await expect(incomplete.getByLabel('Litros', { exact: true })).toHaveValue('100')
  await expect(incomplete.getByLabel('Monto de combustible (CLP)', { exact: true })).toHaveValue('')

  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveText('2 km/L')
  await expect(editor.getByText('carga incompleta', { exact: true })).toBeVisible()
})

/** Dos viajes con cargas completas a los que les falta un extremo del odómetro. */
const tripsWithoutOdometer = [
  {
    ...tripWithEfficiency,
    id: 'flete-sin-inicial',
    date: '2026-05-14',
    destination: 'Rancagua',
    startOdometer: null,
  },
  {
    ...tripWithEfficiency,
    id: 'flete-sin-final',
    date: '2026-05-13',
    destination: 'Talca',
    endOdometer: null,
  },
]

test('avisar carga incompleta sin km/L cuando falta el odómetro inicial o el final', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(
    ({ tripsKey, expensesKey, trips }) => {
      window.localStorage.setItem(tripsKey, trips)
      window.localStorage.setItem(expensesKey, JSON.stringify([]))
    },
    {
      tripsKey,
      expensesKey,
      trips: JSON.stringify(tripsWithoutOdometer),
    },
  )

  await page.goto('/fletes')
  const rows = page.getByRole('main').getByRole('listitem')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0).getByText('carga incompleta', { exact: true })).toBeVisible()
  await expect(rows.nth(1).getByText('carga incompleta', { exact: true })).toBeVisible()

  await rows.nth(0).getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
  await expect(editor.getByText('carga incompleta', { exact: true })).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL('/fletes')

  await rows.nth(1).getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await expect(editor).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
  await expect(editor.getByText('carga incompleta', { exact: true })).toBeVisible()
})

/** Un viaje sin cargas y otro con una sola carga incompleta: ninguno tiene cargas completas. */
const tripsWithoutCompleteFuel = [
  {
    ...tripWithEfficiency,
    id: 'flete-sin-cargas',
    date: '2026-05-14',
    destination: 'Rancagua',
    fuelLoads: [],
  },
  {
    ...tripWithEfficiency,
    id: 'flete-solo-incompleta',
    date: '2026-05-13',
    destination: 'Talca',
    fuelLoads: [{ id: 'carga-sin-monto', odometer: 120400, liters: 100, amount: null }],
  },
]

test('avisar no hay registro de cargas o carga incompleta sin km/L cuando no hay cargas completas', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(
    ({ tripsKey, expensesKey, trips }) => {
      window.localStorage.setItem(tripsKey, trips)
      window.localStorage.setItem(expensesKey, JSON.stringify([]))
    },
    {
      tripsKey,
      expensesKey,
      trips: JSON.stringify(tripsWithoutCompleteFuel),
    },
  )

  await page.goto('/fletes')
  const rows = page.getByRole('main').getByRole('listitem')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0).getByText('no hay registro de cargas', { exact: true })).toBeVisible()
  await expect(rows.nth(1).getByText('carga incompleta', { exact: true })).toBeVisible()

  await rows.nth(0).getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await editor.getByRole('button', { name: '+ Carga', exact: true }).click()
  await expect(editor.getByRole('group', { name: 'Carga 1', exact: true })).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
  await expect(editor.getByText('no hay registro de cargas', { exact: true })).toBeVisible()
  await expect(editor.getByText('carga incompleta', { exact: true })).toHaveCount(0)

  await page.goBack()
  await expect(page).toHaveURL('/fletes')

  await rows.nth(1).getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await expect(editor).toBeVisible()
  await expect(editor.getByRole('group', { name: 'Carga 1', exact: true })).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
  await expect(editor.getByText('carga incompleta', { exact: true })).toBeVisible()
  await expect(editor.getByText('no hay registro de cargas', { exact: true })).toHaveCount(0)
})

/** Un viaje de 600 km con una sola carga completa de 300 L: 2 km/L. */
const tripWithOneCompleteFuel = {
  id: 'flete-rendimiento-completo',
  date: '2026-05-14',
  destination: 'Rancagua',
  startOdometer: 120000,
  endOdometer: 120600,
  fuelLoads: [{ id: 'carga-completa-1', odometer: 120100, liters: 300, amount: 280000 }],
}

test('mostrar km/L en la tarjeta de «Mis fletes» con una carga completa', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(
    ({ tripsKey, expensesKey, trips }) => {
      window.localStorage.setItem(tripsKey, trips)
      window.localStorage.setItem(expensesKey, JSON.stringify([]))
    },
    {
      tripsKey,
      expensesKey,
      trips: JSON.stringify([tripWithOneCompleteFuel]),
    },
  )

  await page.goto('/fletes')
  const row = page.getByRole('main').getByRole('listitem')
  await expect(row).toHaveCount(1)
  const cardEfficiency = row.getByLabel('Rendimiento', { exact: true })
  await expect(cardEfficiency).toBeVisible()
  await expect(cardEfficiency).toHaveText('2 km/L')
  await expect(row.getByText('no hay registro de cargas', { exact: true })).toHaveCount(0)
  await expect(row.getByText('carga incompleta', { exact: true })).toHaveCount(0)
})

/** Un viaje de 600 km con una carga completa que anotó 0 L: los litros suman cero. */
const tripWithZeroLiters = {
  id: 'flete-cero-litros',
  date: '2026-05-14',
  destination: 'Rancagua',
  startOdometer: 120000,
  endOdometer: 120600,
  fuelLoads: [{ id: 'carga-cero-litros', odometer: 120100, liters: 0, amount: 95000 }],
}

test('mostrar «carga incompleta» cuando las cargas completas suman cero litros', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(
    ({ tripsKey, expensesKey, trips }) => {
      window.localStorage.setItem(tripsKey, trips)
      window.localStorage.setItem(expensesKey, JSON.stringify([]))
    },
    {
      tripsKey,
      expensesKey,
      trips: JSON.stringify([tripWithZeroLiters]),
    },
  )

  await page.goto('/fletes')
  const row = page.getByRole('main').getByRole('listitem')
  await expect(row).toHaveCount(1)
  await expect(row.getByText('carga incompleta', { exact: true })).toBeVisible()
  await expect(row.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
  await expect(row.getByText('no hay registro de cargas', { exact: true })).toHaveCount(0)
  await row.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  await expect(editor.getByText('carga incompleta', { exact: true })).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
  await expect(editor.getByText('no hay registro de cargas', { exact: true })).toHaveCount(0)
  await expect(
    fuelLoadGroup(page, 1).getByLabel('Litros', { exact: true }),
  ).toHaveValue('0')
})

/** Dos viajes con una carga completa cada uno: uno con distancia cero y otro negativa. */
const tripsWithNonPositiveDistance = [
  {
    ...tripWithOneCompleteFuel,
    id: 'flete-distancia-cero',
    date: '2026-05-14',
    startOdometer: 120600,
    endOdometer: 120600,
  },
  {
    ...tripWithOneCompleteFuel,
    id: 'flete-distancia-negativa',
    date: '2026-05-13',
    destination: 'Talca',
    startOdometer: 120600,
    endOdometer: 120000,
  },
]

test('mostrar «carga incompleta» cuando la distancia no es positiva', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(
    ({ tripsKey, expensesKey, trips }) => {
      window.localStorage.setItem(tripsKey, trips)
      window.localStorage.setItem(expensesKey, JSON.stringify([]))
    },
    {
      tripsKey,
      expensesKey,
      trips: JSON.stringify(tripsWithNonPositiveDistance),
    },
  )

  await page.goto('/fletes')
  const rows = page.getByRole('main').getByRole('listitem')
  await expect(rows).toHaveCount(2)
  for (const row of [rows.nth(0), rows.nth(1)]) {
    await expect(row.getByText('carga incompleta', { exact: true })).toBeVisible()
    await expect(row.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
    await expect(row.getByText('no hay registro de cargas', { exact: true })).toHaveCount(0)
  }

  const editor = page.getByRole('region', { name: 'Editar flete' })
  await rows.nth(0).getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await expect(editor).toBeVisible()
  await expect(editor.getByText('carga incompleta', { exact: true })).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)

  await page.goBack()
  await expect(page).toHaveURL('/fletes')

  await rows.nth(1).getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await expect(editor).toBeVisible()
  await expect(editor.getByText('carga incompleta', { exact: true })).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
})

/** Un viaje de 600 km con dos cargas completas: 100 L + 200 L = 300 L dan 2 km/L. */
const tripToDeleteFuel = {
  id: 'flete-eliminar-carga',
  date: '2026-05-14',
  destination: 'Rancagua',
  startOdometer: 120000,
  endOdometer: 120600,
  fuelLoads: [
    { id: 'carga-eliminar-1', odometer: 120100, liters: 100, amount: 95000 },
    { id: 'carga-eliminar-2', odometer: 120400, liters: 200, amount: 190000 },
  ],
}

test('eliminar una carga de combustible con confirmación', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(
    ({ tripsKey, expensesKey, trips }) => {
      window.localStorage.setItem(tripsKey, trips)
      window.localStorage.setItem(expensesKey, JSON.stringify([]))
    },
    {
      tripsKey,
      expensesKey,
      trips: JSON.stringify([tripToDeleteFuel]),
    },
  )

  await page.goto('/fletes')
  const row = page.getByRole('main').getByRole('listitem')
  await expect(row).toHaveCount(1)
  await row.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)

  const editor = page.getByRole('region', { name: 'Editar flete' })
  await expect(editor).toBeVisible()
  const loads = page.getByRole('group', { name: /^Carga \d+$/ })
  await expect(loads).toHaveCount(2)
  const confirmation = page.getByRole('dialog')

  await fuelLoadGroup(page, 1).getByRole('button', { name: 'Eliminar carga 1' }).click()
  await expect(confirmation).toBeVisible()
  await expect(confirmation).toHaveAccessibleName('¿Eliminar Carga 1?')
  await expect(confirmation).toHaveAccessibleDescription(
    'Se quita solo de este flete. Las demás cargas y los datos del viaje quedan como están.',
  )
  await confirmation.getByRole('button', { name: 'Cancelar' }).click()
  await expect(confirmation).toBeHidden()
  await expect(loads).toHaveCount(2)

  const first = fuelLoadGroup(page, 1)
  await expect(first.getByLabel('Odómetro de la carga (km)', { exact: true })).toHaveValue('120.100')
  await expect(first.getByLabel('Litros', { exact: true })).toHaveValue('100')
  await expect(first.getByLabel('Monto de combustible (CLP)', { exact: true })).toHaveValue(
    '95.000',
  )
  const second = fuelLoadGroup(page, 2)
  await expect(second.getByLabel('Odómetro de la carga (km)', { exact: true })).toHaveValue('120.400')
  await expect(second.getByLabel('Litros', { exact: true })).toHaveValue('200')
  await expect(second.getByLabel('Monto de combustible (CLP)', { exact: true })).toHaveValue(
    '190.000',
  )

  await fuelLoadGroup(page, 1).getByRole('button', { name: 'Eliminar carga 1' }).click()
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Sí, eliminar carga' }).click()
  await expect(confirmation).toBeHidden()

  await expect(loads).toHaveCount(1)
  const remaining = fuelLoadGroup(page, 1)
  await expect(remaining.getByLabel('Odómetro de la carga (km)', { exact: true })).toHaveValue(
    '120.400',
  )
  await expect(remaining.getByLabel('Litros', { exact: true })).toHaveValue('200')
  await expect(remaining.getByLabel('Monto de combustible (CLP)', { exact: true })).toHaveValue(
    '190.000',
  )
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveText('3 km/L')
  await expect(editor.getByText('carga incompleta', { exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  const savedRow = page.getByRole('main').getByRole('listitem')
  await expect(savedRow).toHaveCount(1)
  await expect(savedRow.getByLabel('Rendimiento', { exact: true })).toHaveText('3 km/L')
  await expect(savedRow.getByText('carga incompleta', { exact: true })).toHaveCount(0)

  await savedRow.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/.+\/editar$/)
  await expect(editor).toBeVisible()
  await expect(loads).toHaveCount(1)
  const reopened = fuelLoadGroup(page, 1)
  await expect(reopened.getByLabel('Odómetro de la carga (km)', { exact: true })).toHaveValue(
    '120.400',
  )
  await expect(reopened.getByLabel('Litros', { exact: true })).toHaveValue('200')
  await expect(reopened.getByLabel('Monto de combustible (CLP)', { exact: true })).toHaveValue(
    '190.000',
  )
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveText('3 km/L')

  await fuelLoadGroup(page, 1).getByRole('button', { name: 'Eliminar carga 1' }).click()
  await expect(confirmation).toBeVisible()
  await confirmation.getByRole('button', { name: 'Sí, eliminar carga' }).click()
  await expect(confirmation).toBeHidden()
  await expect(loads).toHaveCount(0)
  await editor.getByRole('button', { name: '+ Carga', exact: true }).click()
  await expect(editor.getByText('no hay registro de cargas', { exact: true })).toBeVisible()
  await expect(editor.getByLabel('Rendimiento', { exact: true })).toHaveCount(0)
})
