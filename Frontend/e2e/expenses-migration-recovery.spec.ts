import { expect, test, type Page } from '@playwright/test'

/**
 * La migración de los gastos, por sus bordes feos.
 *
 * Las tres pruebas salieron de una verificación independiente que probó la migración con cortes entre
 * cada escritura y con almacenes manipulados a mano. La conclusión fue que no se pierde ni se duplica
 * nada, y estas son las conductas que sostienen esa conclusión: un respaldo restaurado, un gasto
 * heredado que pisa a uno que ya está, y un almacén roto.
 *
 * Siembran el almacén directamente porque son datos que la pantalla de hoy no puede producir.
 */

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

/** Las filas de la lista de gastos. */
const expenseRows = (page: Page) => page.getByRole('main').getByRole('listitem')

/**
 * La fila `position` de la lista, en el orden en que se ve: el `fieldset` con `legend` «Gasto N».
 *
 * El concepto y el monto se leen de los casilleros que los rotulan: un `<input>` guarda su valor
 * como valor del DOM, no como texto de la fila.
 */
const expenseGroup = (page: Page, position: number) =>
  page.getByRole('group', { name: `Gasto ${position}`, exact: true })

test('un respaldo restaurado después de migrar no duplica ni reasigna los gastos', async ({
  page,
}) => {
  /** Un flete con la forma de la Historia 3a: los gastos adentro y sin lista propia. */
  const legacy = {
    id: 'viejo-con-gastos',
    date: '2026-06-14',
    destination: 'Rancagua',
    expenses: [
      { id: 'gasto-1', date: '2026-06-14', concept: 'Peaje', amount: 4000 },
      { id: 'gasto-2', date: '2026-06-15', concept: 'Pensión', amount: 12000 },
    ],
  } as const

  await seed(page, '/gastos', { trips: [legacy] })
  await expect(expenseRows(page)).toHaveCount(2)

  // Restaurar el respaldo viejo deja los fletes como estaban: la migración vuelve a ver lo mismo.
  await seed(page, '/gastos', { trips: [legacy] })
  await expect(expenseRows(page), 'reintentar no duplica').toHaveCount(2)

  // La fila 1 es la del gasto más reciente (el 15 de junio) y la 2 la del peaje, que es el del 14.
  const peaje = expenseGroup(page, 2)
  await expect(
    peaje.getByLabel('Concepto del gasto', { exact: true }),
    'el peaje del flete es el que quedó',
  ).toHaveValue('Peaje')
  await expect(peaje.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4.000')
  await expect(
    peaje.getByLabel('Flete del gasto', { exact: true }),
    'sigue asociado a su flete',
  ).toHaveValue('viejo-con-gastos')

  await page.goto('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(2)
})

test('un gasto heredado con un id que ya está en la lista se saltea', async ({ page }) => {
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

  const group = expenseGroup(page, 1)
  await expect(
    group.getByLabel('Concepto del gasto', { exact: true }),
    'gana el gasto de la lista nueva',
  ).toHaveValue('Peaje')
  await expect(group.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4.000')
  await expect(
    group.getByLabel('Monto del gasto (CLP)', { exact: true }),
    'no gana la copia del flete',
  ).not.toHaveValue('9.999')
})

test('un almacén roto se saltea gasto por gasto y no rompe las pantallas', async ({ page }) => {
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
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gastos')
  await expect(expenseRows(page), 'solo sobrevive el gasto con forma').toHaveCount(1)
  await expect(
    expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true }),
    'el gasto bueno es el que se ve',
  ).toHaveValue('Peaje')

  await page.goto('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  const expensesShown = page.getByRole('group', { name: /^Gasto \d+$/ })
  await expect(expensesShown, 'el editor no inventa filas rotas').toHaveCount(1)
  await expect(expensesShown.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Peaje')
})
