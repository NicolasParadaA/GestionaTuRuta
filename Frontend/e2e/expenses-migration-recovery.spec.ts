import { expect, test, type Page } from '@playwright/test'

/**
 * Recuperación de la migración de gastos en la pantalla «Mis gastos» rediseñada.
 *
 * Un respaldo restaurado, un gasto heredado que pisa a uno que ya está y un almacén roto: la
 * lista unificada de movimientos muestra los gastos válidos y la edición los sigue leyendo.
 */

const fixedNow = new Date(2026, 11, 15, 12, 0, 0)
const tripsKey = 'mi-cuaderno-de-ruta.fletes.v1'
const expensesKey = 'mi-cuaderno-de-ruta.gastos.v1'

/** Deja el almacén como lo dejaría una versión anterior y abre `path`. */
async function seed(
  page: Page,
  path: string,
  values: { trips?: unknown; gastos?: string },
): Promise<void> {
  await page.goto('/')
  await page.evaluate(
    ({ key, payload }: { key: string; payload: string }) =>
      window.localStorage.setItem(key, payload),
    { key: tripsKey, payload: JSON.stringify(values.trips ?? []) },
  )
  if (values.gastos !== undefined) {
    await page.evaluate(
      ({ key, payload }: { key: string; payload: string }) =>
        window.localStorage.setItem(key, payload),
      { key: expensesKey, payload: values.gastos },
    )
  }
  await page.goto(path)
}

/** Las filas de la lista de movimientos. */
const expenseRows = (page: Page) => page.getByRole('main').getByRole('listitem')

test('un respaldo restaurado después de migrar no duplica ni reasigna los gastos', async ({
  page,
}) => {
  await page.clock.install({ time: fixedNow })

  /** Un flete con la forma de la Historia 3a: los gastos adentro y sin lista propia. */
  const legacy = {
    id: 'viejo-con-gastos',
    date: '2026-06-14',
    destination: 'Rancagua',
    expenses: [
      { id: 'gasto-1', date: '2026-06-14', concept: 'Peaje', amount: 4000 },
      { id: 'gasto-2', date: '2026-06-15', concept: 'Estacionamiento', amount: 12000 },
    ],
  } as const

  await seed(page, '/gastos', { trips: [legacy] })
  await expect(expenseRows(page)).toHaveCount(2)

  // Restaurar el respaldo viejo deja los fletes como estaban: la migración vuelve a ver lo mismo.
  await seed(page, '/gastos', { trips: [legacy] })
  await expect(expenseRows(page), 'reintentar no duplica').toHaveCount(2)

  // La fila 1 es la del gasto más reciente (15 de junio) y la 2 la del peaje del 14.
  const estacionamiento = expenseRows(page).nth(0)
  await expect(estacionamiento.getByText('Estacionamiento', { exact: true })).toBeVisible()
  await expect(estacionamiento.getByText('$12.000', { exact: true })).toBeVisible()

  const peaje = expenseRows(page).nth(1)
  await expect(peaje.getByRole('button')).toBeVisible()
  await expect(peaje.getByText('Peaje', { exact: true }), 'el peaje del flete es el que quedó').toBeVisible()
  await expect(peaje.getByText('$4.000', { exact: true })).toBeVisible()

  await peaje.getByRole('button').click()
  const dialog = page.getByRole('dialog', { name: 'Editar gasto' })
  await expect(dialog.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Peaje')
  await expect(dialog.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4.000')
  await expect(
    dialog.getByLabel('Flete', { exact: true }),
    'sigue asociado a su flete',
  ).toHaveValue('viejo-con-gastos')
  await dialog.getByRole('button', { name: 'Cancelar' }).click()

  await page.goto('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(2)
})

test('un gasto heredado con un id que ya está en la lista se saltea', async ({ page }) => {
  await page.clock.install({ time: fixedNow })

  /** El mismo gasto, con otro monto, todavía dentro del flete: la lista nueva manda. */
  const legacy = {
    id: 'viejo',
    date: '2026-06-14',
    destination: 'Rancagua',
    expenses: [{ id: 'gasto-1', date: '2026-06-14', concept: 'Peaje repetido', amount: 9999 }],
  } as const

  await seed(page, '/gastos', {
    trips: [legacy],
    gastos: JSON.stringify([
      { id: 'gasto-1', tripId: 'viejo', date: '2026-06-14', concept: 'Peaje', amount: 4000 },
    ]),
  })

  await expect(expenseRows(page), 'la identidad manda: uno solo').toHaveCount(1)
  const row = expenseRows(page).first()
  await expect(row.getByText('Peaje', { exact: true }), 'gana el gasto de la lista nueva').toBeVisible()
  await expect(row.getByText('$4.000', { exact: true })).toBeVisible()
  await expect(row.getByText('$9.999', { exact: true }), 'no gana la copia del flete').toHaveCount(0)

  await row.getByRole('button').click()
  const dialog = page.getByRole('dialog', { name: 'Editar gasto' })
  await expect(dialog.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Peaje')
  await expect(dialog.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4.000')
})

test('un almacén roto se saltea gasto por gasto y no rompe las pantallas', async ({ page }) => {
  await page.clock.install({ time: fixedNow })

  /** Un flete escrito a mano: dos entradas que no son gastos y una que sí. */
  const legacy = {
    id: 'viejo',
    date: '2026-06-14',
    destination: 'Rancagua',
    expenses: [
      null,
      { concept: 'sin identidad', amount: 500 },
      { id: 'gasto-ok', date: '2026-06-14', concept: 'Peaje', amount: 4000 },
    ],
  } as const

  await seed(page, '/gastos', { trips: [legacy], gastos: '{no es json' })

  // La aplicación abre y muestra el gasto bueno; las entradas rotas se descartan de a una.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mis gastos')
  await expect(expenseRows(page), 'solo sobrevive el gasto con forma').toHaveCount(1)
  const row = expenseRows(page).first()
  await expect(row.getByText('Peaje', { exact: true }), 'el gasto bueno es el que se ve').toBeVisible()
  await expect(row.getByText('$4.000', { exact: true })).toBeVisible()

  await row.getByRole('button').click()
  await expect(
    page.getByRole('dialog', { name: 'Editar gasto' }).getByLabel('Concepto del gasto', {
      exact: true,
    }),
  ).toHaveValue('Peaje')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()

  await page.goto('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  const expensesShown = page.getByRole('group', { name: /^Gasto \d+$/ })
  await expect(expensesShown, 'el editor no inventa filas rotas').toHaveCount(1)
  await expect(expensesShown.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Peaje')
})
