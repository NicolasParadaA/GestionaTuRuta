import { expect, test, type Page } from '../fixtures'
import { boxOf, installClock } from '../support'

/**
 * S6 — Pista horizontal del editor de flete en móvil: sin barra de scroll visible y con
 * desplazamiento automático para mantener a la vista el paso activo al avanzar y retroceder.
 */

const main = (page: Page) => page.getByRole('main')
const stepLabels = [
  'Datos del flete',
  'Combustible y odómetro',
  'Gastos del flete',
  'Abonos del flete',
] as const
const stepGroup = (page: Page) =>
  main(page).getByRole('group', { name: 'Secciones del flete' })
const stepControl = (page: Page, label: (typeof stepLabels)[number]) =>
  main(page).getByRole('button', { name: label, exact: true })
const stepIndicator = (page: Page) => main(page).getByText(/^Paso \d de 4$/)

test('en móvil la pista horizontal oculta su scrollbar y mantiene visible el paso activo al avanzar y retroceder', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/fletes/nuevo')

  const group = stepGroup(page)
  await expect(group).toHaveClass(/step-slider-track/)
  expect(await group.evaluate((node) => getComputedStyle(node).scrollbarWidth)).toBe('none')

  const next = main(page).getByRole('button', { name: 'Paso siguiente', exact: true })
  const previous = main(page).getByRole('button', { name: 'Paso anterior', exact: true })
  const activeIsVisibleInTrack = async (label: (typeof stepLabels)[number]) => {
    const trackBox = await boxOf(group)
    const buttonBox = await boxOf(stepControl(page, label))
    return (
      buttonBox.x >= trackBox.x - 1 &&
      buttonBox.x + buttonBox.width <= trackBox.x + trackBox.width + 1
    )
  }

  await next.click()
  await next.click()
  await next.click()
  await expect(stepIndicator(page)).toHaveText('Paso 4 de 4')
  await expect.poll(() => group.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0)
  await expect.poll(() => activeIsVisibleInTrack('Abonos del flete')).toBe(true)

  await previous.click()
  await previous.click()
  await previous.click()
  await expect(stepIndicator(page)).toHaveText('Paso 1 de 4')
  await expect.poll(() => group.evaluate((node) => node.scrollLeft)).toBe(0)
  await expect.poll(() => activeIsVisibleInTrack('Datos del flete')).toBe(true)
})
