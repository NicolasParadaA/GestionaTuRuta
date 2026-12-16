import { expect, test, type Page } from '@playwright/test'

/**
 * Historia 3b / T4 — Migración de gastos heredados a la pantalla «Mis gastos» rediseñada.
 *
 * Lo que antes vivía dentro de cada flete (`trip.expenses`) pasa a la lista propia y se ve como
 * movimientos en «Mis gastos», además de seguir apareciendo en el editor de su flete. La
 * migración tiene que ser idempotente y no tocar abonos ni datos del viaje.
 *
 * Se siembra el almacén directamente porque es una forma que la interfaz de hoy no produce; las
 * afirmaciones se hacen sobre lo que muestran las pantallas, nunca sobre `localStorage`.
 *
 * Y se siembra después de abrir la aplicación: así se prueba el caso real de un respaldo restaurado
 * o una pestaña vieja, donde la migración ya pudo correr una vez y tiene que seguir siendo
 * idempotente cuando aparece un flete con gastos heredados.
 */

const fixedNow = new Date(2026, 11, 15, 12, 0, 0)
const tripsKey = 'mi-cuaderno-de-ruta.fletes.v1'

/** Siembra el almacén con fletes ya guardados, sin escribir la clave nueva de gastos. */
async function seedTrips(page: Page, trips: readonly unknown[]): Promise<void> {
  await page.clock.install({ time: fixedNow })
  await page.goto('/')
  await page.evaluate(
    ({ key, payload }: { key: string; payload: string }) =>
      window.localStorage.setItem(key, payload),
    { key: tripsKey, payload: JSON.stringify(trips) },
  )
}

/** Los movimientos guardados que la pantalla «Mis gastos» está mostrando, en su orden. */
const expenseRows = (page: Page) => page.getByRole('main').getByRole('listitem')

/** El `fieldset` «Gasto N» del editor del flete. */
const expenseGroup = (page: Page, position: number) =>
  page.getByRole('group', { name: `Gasto ${position}`, exact: true })

test('los gastos que hoy viven dentro de los fletes siguen ahí, asociados', async ({ page }) => {
  /** Un flete con la forma de la Historia 3a: sus gastos adentro y ninguna clave `tripId`. */
  const legacy = {
    id: 'viejo-con-gastos',
    date: '2026-06-14',
    destination: 'Rancagua',
    notes: 'Descarga en patio',
    advances: [{ id: 'abono-1', date: '2026-06-14', concept: 'Peaje y petróleo', amount: 150000 }],
    expenses: [
      { id: 'gasto-1', date: '2026-06-14', concept: 'Peaje', amount: 4000 },
      { id: 'gasto-2', date: '2026-06-15', concept: 'Estacionamiento', amount: 12000 },
    ],
  } as const

  await seedTrips(page, [legacy])

  // Se abre la aplicación de nuevo, que es cuando la migración corre, y se entra por la barra.
  await page.goto('/')
  await page
    .getByRole('navigation', { name: 'Navegación principal' })
    .getByRole('link', { name: 'Ver mis gastos' })
    .click()
  await expect(page).toHaveURL('/gastos')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mis gastos')

  // Los dos gastos migrados aparecen como movimientos ordenados por fecha descendente.
  await expect(expenseRows(page)).toHaveCount(2)

  const estacionamiento = expenseRows(page).nth(0)
  await expect(estacionamiento.getByText('Estacionamiento', { exact: true }), 'el estacionamiento migrado aparece en Mis gastos').toBeVisible()
  await expect(estacionamiento.getByText('$12.000', { exact: true })).toBeVisible()
  await expect(estacionamiento.getByText('15-06-2026 · Rancagua', { exact: true })).toBeVisible()

  const peaje = expenseRows(page).nth(1)
  await expect(peaje.getByText('Peaje', { exact: true }), 'el peaje migrado aparece en Mis gastos').toBeVisible()
  await expect(peaje.getByText('$4.000', { exact: true })).toBeVisible()
  await expect(peaje.getByText('14-06-2026 · Rancagua', { exact: true })).toBeVisible()

  // Al abrir el gasto migrado, su selector apunta al flete original.
  await peaje.getByRole('button').click()
  const dialog = page.getByRole('dialog', { name: 'Editar gasto' })
  await expect(dialog.getByLabel('Flete', { exact: true })).toHaveValue('viejo-con-gastos')
  await expect(dialog.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Peaje')
  await expect(dialog.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4.000')
  await dialog.getByRole('button', { name: 'Cancelar' }).click()

  // Reintentar la migración no duplica nada: recargar deja los mismos dos movimientos.
  await page.reload()
  await expect(expenseRows(page), 'la migración es idempotente').toHaveCount(2)

  // Y siguen en el editor del flete, que es donde el chofer los anotó.
  await page.goto('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/viejo-con-gastos\/editar$/)

  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(2)
  await expect(expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    'Peaje',
  )
  await expect(expenseGroup(page, 1).getByLabel('Monto del gasto', { exact: true })).toHaveValue(
    '4.000',
  )
  await expect(expenseGroup(page, 2).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    'Estacionamiento',
  )
  await expect(expenseGroup(page, 2).getByLabel('Monto del gasto', { exact: true })).toHaveValue(
    '12.000',
  )

  // La migración no tocó los abonos.
  const advanceGroup = page.getByRole('group', { name: 'Abono 1', exact: true })
  await expect(
    advanceGroup.getByLabel('Monto recibido', { exact: true }),
    'el abono quedó como estaba',
  ).toHaveValue('150.000')

  // Guardar el flete desde el editor conserva los dos gastos migrados y el viaje.
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()

  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(2)
  await expect(expenseGroup(page, 1).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    'Peaje',
  )
  await expect(expenseGroup(page, 2).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    'Estacionamiento',
  )

  // Y en «Mis gastos» siguen los mismos dos, sin huérfanos ni repetidos.
  await page.goto('/gastos')
  await expect(expenseRows(page)).toHaveCount(2)
  const peajeAgain = expenseRows(page).filter({ hasText: 'Peaje' })
  await expect(peajeAgain.getByText('14-06-2026 · Rancagua', { exact: true })).toBeVisible()
  await peajeAgain.getByRole('button').click()
  await expect(
    page.getByRole('dialog', { name: 'Editar gasto' }).getByLabel('Flete', { exact: true }),
    'sigue asociado a su flete',
  ).toHaveValue('viejo-con-gastos')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click()
})

test('un flete guardado sin gastos no inventa ninguno', async ({ page }) => {
  /** Un flete tal como lo dejaba la Historia 2: sin la clave `expenses`. */
  const legacy = {
    id: 'viejo-sin-gastos',
    date: '2026-04-20',
    destination: 'Rancagua',
    product: 'ca-24 Asfalto',
    weight: 31000,
  } as const

  await seedTrips(page, [legacy])

  // «Mis gastos» no muestra nada y lo dice en castellano.
  await page.goto('/gastos')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Mis gastos')
  await expect(expenseRows(page), 'sin gastos guardados no hay filas').toHaveCount(0)
  await expect(
    page.getByRole('main').getByText(/Todavía no hay gastos guardados/),
    'la pantalla vacía lo explica',
  ).toBeVisible()

  // El editor del flete ofrece exactamente una fila vacía, con la fecha del viaje propuesta.
  await page.goto('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/viejo-sin-gastos\/editar$/)

  // El flete sin registros parte con el acordeón colapsado: + Gasto despliega su sección.
  await expect(page.getByRole('heading', { name: 'Datos del flete' })).toBeVisible()
  await page.getByRole('button', { name: '+ Gasto', exact: true }).click()
  const expensesShown = page.getByRole('group', { name: /^Gasto \d+$/ })
  await expect(expensesShown, 'el editor ofrece una sola fila vacía').toHaveCount(1)
  await expect(
    expensesShown.getByLabel('Concepto del gasto', { exact: true }),
    'la fila vacía no se rellenó con nada',
  ).toHaveValue('')
  await expect(
    expensesShown.getByLabel('Monto del gasto', { exact: true }),
    'la fila vacía no se rellenó con un cero',
  ).toHaveValue('')
  await expect(expensesShown.getByText('Gasto 1 · 20-04-2026', { exact: true })).toBeVisible()

  // Guardar el flete sin anotar el gasto no inventa uno.
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  await page.goto('/gastos')
  await expect(expenseRows(page), 'guardar el flete no inventó un gasto').toHaveCount(0)
  await expect(page.getByRole('main').getByText(/Todavía no hay gastos guardados/)).toBeVisible()
})
