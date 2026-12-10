import { expect, test, type Page } from '@playwright/test'

/**
 * Historia 3b — Gastos generales, migración de lo guardado (`plan.md`, «Migración de lo guardado»).
 *
 * Lo que hoy vive dentro de cada flete (`trip.expenses`) pasa a una lista propia de gastos, con un
 * flete opcional. Es el único cambio de esta historia que puede perder datos: el chofer ya tiene
 * fletes guardados con sus gastos adentro, y una lectura que los buscara solo en la lista nueva los
 * haría desaparecer de la pantalla.
 *
 * Estas dos pruebas son las únicas de la historia que siembran el almacenamiento, y solo para
 * **escribirlo**: la forma vieja —gastos dentro del flete, sin lista de gastos— es un dato que la
 * interfaz de hoy no puede producir. Las afirmaciones se hacen sobre lo que muestran las pantallas,
 * nunca sobre `localStorage`.
 *
 * Se siembra después de abrir la aplicación, igual que en `trip-expenses.spec.ts`: la página ya
 * cargó una vez antes de que existiera nada que migrar. Eso es justo lo que hay que probar, porque
 * un flete con gastos viejos puede aparecer después de la primera migración —un teléfono que
 * restaura un respaldo, una pestaña que quedó abierta con la versión anterior— y la migración tiene
 * que seguir siendo idempotente en lugar de darse por hecha.
 */

/** La clave con la que una versión anterior dejaba los fletes y sus gastos en el navegador. */
const tripsKey = 'mi-cuaderno-de-ruta.fletes.v1'

/**
 * Siembra el almacén con fletes ya guardados, sin pasar por el formulario y sin escribir la clave
 * nueva de gastos: es exactamente la forma que dejaba la versión anterior.
 */
async function seedTrips(page: Page, trips: readonly unknown[]): Promise<void> {
  await page.goto('/')
  await page.evaluate(
    ({ key, payload }: { key: string; payload: string }) =>
      window.localStorage.setItem(key, payload),
    { key: tripsKey, payload: JSON.stringify(trips) },
  )
}

/** Los gastos que la pantalla «Gastos» está mostrando, en el orden en que los muestra. */
const expenseRows = (page: Page) => page.getByRole('main').getByRole('listitem')

/**
 * E6 (CA6). Los gastos que hoy viven dentro de los fletes siguen todos y siguen asociados a su viaje.
 *
 * Se siembra un flete con la forma vieja —dos gastos adentro, ningún `tripId`, ninguna lista de
 * gastos— y se abre la aplicación como la abriría el chofer después del cambio. Los dos gastos
 * tienen que aparecer en «Gastos», nombrando el flete al que pertenecen por su fecha, y además
 * seguir apareciendo en el editor de ese flete, que es donde el chofer los escribió.
 *
 * La recarga afirma lo que la migración promete: se puede reintentar sin duplicar nada. Y guardar el
 * flete desde el editor no puede perder lo migrado ni tocar los abonos, que esta historia no cambia.
 */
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
      { id: 'gasto-2', date: '2026-06-15', concept: 'Pensión', amount: 12000 },
    ],
  } as const

  await seedTrips(page, [legacy])

  // Se abre la aplicación de nuevo, que es cuando la migración corre, y se entra por la barra.
  await page.goto('/')
  await page
    .getByRole('navigation', { name: 'Navegación principal' })
    .getByRole('link', { name: 'Gastos' })
    .click()
  await expect(page).toHaveURL('/gastos')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gastos')

  // Los dos gastos, con su concepto, su monto y el flete al que pertenecen por su fecha.
  await expect(expenseRows(page)).toHaveCount(2)

  const peaje = expenseRows(page).filter({ hasText: 'Peaje' })
  await expect(peaje, 'el peaje migrado aparece en Gastos').toHaveCount(1)
  await expect(peaje, 'con su monto en es-CL').toContainText('$ 4.000')
  await expect(peaje, 'asociado a su flete por la fecha del flete').toContainText(
    'Flete del 14 de junio de 2026',
  )

  const pension = expenseRows(page).filter({ hasText: 'Pensión' })
  await expect(pension, 'la pensión migrada aparece en Gastos').toHaveCount(1)
  await expect(pension, 'con su monto en es-CL').toContainText('$ 12.000')
  await expect(pension, 'asociada al mismo flete').toContainText('Flete del 14 de junio de 2026')

  // Reintentar la migración no duplica nada: recargar deja los mismos dos gastos.
  await page.reload()
  await expect(expenseRows(page), 'la migración es idempotente').toHaveCount(2)

  // Y siguen en el editor del flete, que es donde el chofer los anotó.
  await page.goto('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/viejo-con-gastos\/editar$/)

  const expenseGroup = (position: number) =>
    page.getByRole('group', { name: `Gasto ${position}`, exact: true })

  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(2)
  await expect(expenseGroup(1).getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Peaje')
  await expect(expenseGroup(1).getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue(
    '4.000',
  )
  await expect(expenseGroup(2).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    'Pensión',
  )
  await expect(expenseGroup(2).getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue(
    '12.000',
  )

  // La migración no tocó los abonos.
  const advanceGroup = page.getByRole('group', { name: 'Abono 1', exact: true })
  await expect(
    advanceGroup.getByLabel('Monto recibido (CLP)', { exact: true }),
    'el abono quedó como estaba',
  ).toHaveValue('150.000')

  // Guardar el flete desde el editor conserva los dos gastos migrados y el viaje.
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()

  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(2)
  await expect(expenseGroup(1).getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Peaje')
  await expect(expenseGroup(2).getByLabel('Concepto del gasto', { exact: true })).toHaveValue(
    'Pensión',
  )

  // Y en «Gastos» siguen los mismos dos, sin huérfanos ni repetidos.
  await page.goto('/gastos')
  await expect(expenseRows(page)).toHaveCount(2)
  await expect(expenseRows(page).filter({ hasText: 'Peaje' })).toContainText(
    'Flete del 14 de junio de 2026',
  )
})

/**
 * E7 (compatibilidad). Un flete guardado sin gastos no inventa ninguno.
 *
 * El borde contrario de E6: un flete anotado antes de los gastos —o por alguien que nunca anotó uno—
 * no trae la clave `expenses`. La migración no tiene que crearle nada, «Gastos» no puede mostrar una
 * fila vacía como si fuera un gasto, y el editor sigue ofreciendo la única fila vacía de siempre.
 *
 * Se guarda el flete desde el editor y se vuelve a mirar «Gastos», porque la fila vacía del
 * formulario se descarta al guardar y no puede reaparecer como un gasto «por completar».
 */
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

  // «Gastos» no muestra nada y lo dice en castellano.
  await page.goto('/gastos')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Gastos')
  await expect(expenseRows(page), 'sin gastos guardados no hay filas').toHaveCount(0)
  await expect(
    page.getByRole('main').getByText(/Todavía no hay gastos guardados/),
    'la pantalla vacía lo explica',
  ).toBeVisible()

  // El editor del flete ofrece exactamente una fila vacía, con la fecha del viaje propuesta.
  await page.goto('/fletes')
  await page.getByRole('link', { name: /^Abrir flete/ }).click()
  await expect(page).toHaveURL(/\/fletes\/viejo-sin-gastos\/editar$/)

  const expensesShown = page.getByRole('group', { name: /^Gasto \d+$/ })
  await expect(expensesShown, 'el editor ofrece una sola fila vacía').toHaveCount(1)
  await expect(
    expensesShown.getByLabel('Concepto del gasto', { exact: true }),
    'la fila vacía no se rellenó con nada',
  ).toHaveValue('')
  await expect(
    expensesShown.getByLabel('Monto del gasto (CLP)', { exact: true }),
    'la fila vacía no se rellenó con un cero',
  ).toHaveValue('')
  await expect(expensesShown.getByLabel('Fecha del gasto', { exact: true })).toHaveValue(legacy.date)

  // Guardar el flete sin anotar el gasto no inventa uno.
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  await page.goto('/gastos')
  await expect(expenseRows(page), 'guardar el flete no inventó un gasto').toHaveCount(0)
  await expect(page.getByRole('main').getByText(/Todavía no hay gastos guardados/)).toBeVisible()
})
