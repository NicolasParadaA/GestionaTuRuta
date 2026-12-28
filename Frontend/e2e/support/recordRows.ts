import { expect, type Locator, type Page } from '../fixtures'

/** Las filas de una lista dentro del contenido principal. */
export const mainRows = (page: Page): Locator => page.getByRole('main').getByRole('listitem')

/** Abre explícitamente el detalle de una tarjeta de «Mis fletes» antes de inspeccionarla o accionarla. */
export async function openTripCard(row: Locator): Promise<void> {
  const toggle = row.getByRole('button', { name: 'Detalles del flete', exact: true })
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') {
    await toggle.click()
  }
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
}

/** La tarjeta de una sección del formulario, ubicada por su encabezado. */
export const card = (page: Page, title: string): Locator =>
  page
    .getByRole('main')
    .getByRole('heading', { level: 2, name: title })
    .locator('xpath=ancestor::section[1]')

export const group = (page: Page, name: string): Locator =>
  page.getByRole('group', { name, exact: true })

export const advanceGroup = (page: Page, position: number): Locator =>
  page.getByRole('group', { name: `Abono ${position}`, exact: true })

export const expenseGroup = (page: Page, position: number): Locator =>
  page.getByRole('group', { name: `Gasto ${position}`, exact: true })

export const fuelLoadGroup = (page: Page, position: number): Locator =>
  page.getByRole('group', { name: `Carga ${position}` })
