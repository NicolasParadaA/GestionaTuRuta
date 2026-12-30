import { expect, type Page } from '../fixtures'
import { advanceGroup, expenseGroup, fuelLoadGroup } from './recordRows'

export type AdvanceCategoryLabel =
  | 'Peajes'
  | 'Repuestos'
  | 'Alimentación'
  | 'Pasajes'
  | 'Combustible (efectivo)'
  | 'Otros'

export type AdvanceFields = {
  category: AdvanceCategoryLabel
  /** Descripción obligatoria cuando la categoría es «Otros». */
  concept?: string
  amount: string
}
export type ExpenseFields = {
  category: AdvanceCategoryLabel
  amount: string
  description?: string
}
export type FuelLoadFields = {
  odometer: string
  liters: string
  amount: string
  paymentMethod?: 'Efectivo' | 'Shell (crédito)' | 'Copec (crédito)'
  fuelDate?: string
  fuelGuide?: string
}

export type TripEditorStep =
  | 'Datos del flete'
  | 'Combustible y odómetro'
  | 'Gastos del flete'
  | 'Abonos del flete'

/** Selecciona un paso del slider del editor de flete y espera a que quede activo. */
export async function selectTripStep(page: Page, step: TripEditorStep): Promise<void> {
  const control = page.getByRole('button', { name: step, exact: true })
  await control.click()
  await expect(control).toHaveAttribute('aria-current', 'step')
  await expect(page.getByRole('region', { name: step, exact: true })).toBeVisible()
}

/** Alias de compatibilidad para los specs previos que aún llaman «pestaña» al paso. */
export const selectTripTab = selectTripStep

const actionSteps: Record<string, TripEditorStep> = {
  '+ Carga': 'Combustible y odómetro',
  '+ Gasto': 'Gastos del flete',
  '+ Abono': 'Abonos del flete',
}

/** Selecciona el paso que contiene la sección que antes se expandía desde el acordeón. */
export async function expandSection(page: Page, action: string): Promise<void> {
  await page.getByRole('group', { name: 'Secciones del flete' }).waitFor()
  const step = actionSteps[action]
  if (step !== undefined) await selectTripStep(page, step)
}

export async function expandFuel(page: Page): Promise<void> {
  await expandSection(page, '+ Carga')
}

/** Elige categoría, completa la descripción de «Otros» si corresponde y escribe el monto. */
export async function fillAdvance(
  page: Page,
  position: number,
  data: AdvanceFields,
): Promise<void> {
  await expandSection(page, '+ Abono')
  const group = advanceGroup(page, position)
  await group
    .getByLabel('Categoría del abono', { exact: true })
    .selectOption({ label: data.category })
  if (data.category === 'Otros') {
    await group
      .getByLabel('Descripción del abono Otros', { exact: true })
      .fill(data.concept ?? 'Descripción del abono Otros')
  }
  await group.getByLabel('Monto recibido (CLP)', { exact: true }).fill(data.amount)
}

/** Elige la categoría y escribe el monto de un gasto y deja el resto del formulario como está. */
export async function fillExpense(
  page: Page,
  position: number,
  fields: ExpenseFields,
): Promise<void> {
  await expandSection(page, '+ Gasto')
  const group = expenseGroup(page, position)
  await group
    .getByLabel('Categoría del gasto', { exact: true })
    .selectOption({ label: fields.category })
  await group.getByLabel('Monto del gasto (CLP)', { exact: true }).fill(fields.amount)
  if (fields.category === 'Otros') {
    await group
      .getByLabel('Descripción del gasto Otros', { exact: true })
      .fill(fields.description ?? 'Detalle del gasto Otros')
  }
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
  await group
    .getByLabel('Fecha de carga', { exact: true })
    .fill(load.fuelDate ?? '2026-05-14')
  await group
    .getByLabel('Número de guía', { exact: true })
    .fill(load.fuelGuide ?? `E2E-${position}`)
  await group
    .getByLabel('Método de pago', { exact: true })
    .selectOption({ label: load.paymentMethod ?? 'Efectivo' })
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
