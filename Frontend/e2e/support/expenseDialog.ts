import { expect, type Page } from '../fixtures'
import { mainRows } from './recordRows'

export type ExpenseDialogFields = {
  date?: string
  category: string
  amount: string
  description?: string
  tripOption?: string
  needsReview?: boolean
}

/** Abre el modal de alta desde la acción principal de «Mis gastos». */
export async function openCreateExpense(page: Page) {
  await page.getByRole('button', { name: 'Anotar gasto en flete' }).click()
  const dialog = page.getByRole('dialog', { name: 'Anotar gasto en flete' })
  await expect(dialog).toBeVisible()
  // S8 exige un flete: espera a que la lista sembrada por la prueba esté cargada en el selector.
  await expect(dialog.getByLabel('Flete', { exact: true }).locator('option').first()).not.toHaveText(
    'No hay fletes disponibles',
  )
  return dialog
}

/** Abre la edición de la primera fila de movimientos que contiene el texto indicado. */
export async function openEditExpense(page: Page, rowText: string) {
  const row = mainRows(page).filter({ hasText: rowText }).first()
  await row.getByRole('button').click()
  const dialog = page.getByRole('dialog', { name: 'Editar gasto' })
  await expect(dialog).toBeVisible()
  return dialog
}

/** Crea un gasto desde el modal: rellena lo indicado y guarda. */
export async function createExpense(page: Page, fields: ExpenseDialogFields): Promise<void> {
  const dialog = await openCreateExpense(page)
  if (fields.date !== undefined) {
    await dialog.getByLabel('Fecha del gasto', { exact: true }).fill(fields.date)
  }
  await dialog
    .getByLabel('Categoría del gasto', { exact: true })
    .selectOption({ label: fields.category })
  await dialog.getByLabel('Monto del gasto (CLP)', { exact: true }).fill(fields.amount)
  if (fields.category === 'Otros') {
    await dialog
      .getByLabel('Descripción del gasto Otros', { exact: true })
      .fill(fields.description ?? 'Detalle del gasto Otros')
  }
  if (fields.tripOption !== undefined) {
    await dialog.getByLabel('Flete', { exact: true }).selectOption({ label: fields.tripOption })
  }
  if (fields.needsReview !== undefined) {
    const review = dialog.getByLabel('Por revisar', { exact: true })
    if (fields.needsReview) await review.check()
    else await review.uncheck()
  }
  await dialog.getByRole('button', { name: 'Guardar gasto' }).click()
  await expect(dialog).toBeHidden()
}
