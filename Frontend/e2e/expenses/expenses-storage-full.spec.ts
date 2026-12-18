import { expect, test } from '../fixtures'
import {
  expensesStorageKey,
  failNextWriteTo,
  mainRows,
  seedLegacyTripsAfterLoad,
} from '../support'

/**
 * El almacén que se llena, por sus bordes.
 *
 * Estas pruebas existen por lo que encontró la revisión nativa: guardar un flete desde el editor
 * podía borrar los gastos heredados si la migración no había podido copiarlos, porque el almacén
 * estaba lleno y el fallo se tragaba. La suite de siempre no puede ver esa rama —todo funciona
 * cuando `setItem` funciona—, así que acá se hace fallar a propósito.
 *
 * La trampa se arma antes de cargar la aplicación y falla una sola vez, en la clave que la prueba
 * elige: así el resto del almacén se comporta normal y la prueba no depende del orden interno.
 */

/** Deja un flete con la forma de la Historia 3a: los gastos adentro y sin lista propia. */
const legacyTrip = {
  id: 'viejo-con-gastos',
  date: '2026-06-14',
  destination: 'Rancagua',
  expenses: [{ id: 'gasto-1', date: '2026-06-14', concept: 'Peaje', amount: 4000 }],
} as const

/**
 * Editar un flete cuando la migración no pudo copiar sus gastos no puede borrarlos.
 *
 * Es el hallazgo más grave de la revisión: el editor guardaba `expenses: []` y, con el almacén
 * lleno, esos gastos eran lo único que quedaba de ellos. Ahora el flete conserva lo que tenía y la
 * migración los copia cuando el almacén vuelva a aceptar escrituras.
 */
test('guardar un flete con el almacén lleno no borra los gastos heredados', async ({ page }) => {
  await failNextWriteTo(page, expensesStorageKey)
  await seedLegacyTripsAfterLoad(page, [legacyTrip], { clock: false })

  // La lectura intenta migrar, el guardado de los gastos falla y el fallo se traga: la pantalla abre.
  await page.goto('/fletes/viejo-con-gastos/editar')
  await expect(page).toHaveURL(/\/fletes\/viejo-con-gastos\/editar$/)

  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')

  // Los gastos siguen existiendo: el flete guardado los conservó en su campo heredado.
  await page.goto('/fletes/viejo-con-gastos/editar')
  await expect(page.getByRole('group', { name: /^Gasto \d+$/ })).toHaveCount(1)

  // Y cuando el almacén vuelve a aceptar escrituras, la migración los copia y el flete se vacía.
  await page.goto('/gastos')
  const rows = mainRows(page)
  await expect(rows, 'la migración terminó cuando pudo').toHaveCount(1)
  await expect(rows.getByText('Peaje', { exact: true })).toBeVisible()
  await expect(rows.getByText('$4.000', { exact: true })).toBeVisible()
  await rows.getByRole('button').click()
  const dialog = page.getByRole('dialog', { name: 'Editar gasto' })
  await expect(dialog.getByLabel('Concepto del gasto', { exact: true })).toHaveValue('Peaje')
  await expect(dialog.getByLabel('Monto del gasto (CLP)', { exact: true })).toHaveValue('4.000')
})
