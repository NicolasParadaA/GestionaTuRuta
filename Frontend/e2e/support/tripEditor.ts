import { expect, type Page } from '../fixtures'
import { advanceGroup, expenseGroup, fuelLoadGroup } from './recordRows'

export type AdvanceFields = { concept: string; amount: string }
export type ExpenseFields = { concept: string; amount: string }
export type FuelLoadFields = {
  odometer: string
  liters: string
  amount: string
  paymentMethod?: 'Efectivo' | 'Shell' | 'Copec'
}

/** Expande la sección colapsada del acordeón antes de editar una fila nueva. */
export async function expandSection(page: Page, action: string): Promise<void> {
  await page.getByRole('heading', { name: 'Datos del flete' }).waitFor()
  const button = page.getByRole('button', { name: action, exact: true })
  if ((await button.count()) > 0) await button.click()
}

export async function expandFuel(page: Page): Promise<void> {
  await expandSection(page, '+ Carga')
}

/** Escribe concepto y monto de un abono en el grupo que le corresponde. */
export async function fillAdvance(
  page: Page,
  position: number,
  data: AdvanceFields,
): Promise<void> {
  await expandSection(page, '+ Abono')
  const group = advanceGroup(page, position)
  await group.getByLabel('Concepto del abono', { exact: true }).fill(data.concept)
  await group.getByLabel('Monto recibido (CLP)', { exact: true }).fill(data.amount)
}

/** Escribe concepto y monto de un gasto y deja el resto del formulario como está. */
export async function fillExpense(
  page: Page,
  position: number,
  fields: ExpenseFields,
): Promise<void> {
  await expandSection(page, '+ Gasto')
  const group = expenseGroup(page, position)
  await group.getByLabel('Concepto del gasto', { exact: true }).fill(fields.concept)
  await group.getByLabel('Monto del gasto (CLP)', { exact: true }).fill(fields.amount)
}

/** Agrega y completa la primera carga de combustible. */
export async function fillFuelLoad(
  page: Page,
  position: number,
  load: FuelLoadFields,
): Promise<void> {
  await expandFuel(page)
  const group = fuelLoadGroup(page, position)
  await group.getByLabel('Odómetro carga', { exact: true }).fill(load.odometer)
  await group.getByLabel('Litros', { exact: true }).fill(load.liters)
  await group.getByLabel('Monto (CLP)', { exact: true }).fill(load.amount)
  if (load.paymentMethod !== undefined) {
    await group
      .getByLabel('Método de pago', { exact: true })
      .selectOption({ label: load.paymentMethod })
  }
}

/** Abre el editor directo de un flete sembrado, sin pasar por «Mis fletes». */
export async function openTripEditor(page: Page, tripId: string): Promise<void> {
  await page.goto(`/fletes/${tripId}/editar`)
  await expect(page).toHaveURL(`/fletes/${tripId}/editar`)
}

/** Guarda el flete y espera el retorno a «Mis fletes». */
export async function saveTripAndReturnToList(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Guardar avance' }).click()
  await expect(page).toHaveURL('/fletes')
}
