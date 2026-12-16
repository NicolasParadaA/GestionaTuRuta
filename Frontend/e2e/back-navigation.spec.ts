import { expect, test, type Page } from '@playwright/test'

/**
 * Flecha «Volver atrás» (Opción A): retrocede una entrada del historial del router, de modo que
 * vuelve a la pantalla de la que se venía; cuando no hay una anterior en la app usa el respaldo
 * de cada pantalla.
 */

const tripsKey = 'mi-cuaderno-de-ruta.fletes.v1'
const expensesKey = 'mi-cuaderno-de-ruta.gastos.v1'
const fixedNow = new Date(2026, 11, 15, 12, 0, 0)

async function seedEmpty(page: Page): Promise<void> {
  await page.clock.install({ time: fixedNow })
  await page.addInitScript(
    ({
      tripsStorageKey,
      expensesStorageKey,
    }: {
      tripsStorageKey: string
      expensesStorageKey: string
    }) => {
      window.localStorage.setItem(tripsStorageKey, '[]')
      window.localStorage.setItem(expensesStorageKey, '[]')
    },
    { tripsStorageKey: tripsKey, expensesStorageKey: expensesKey },
  )
}

const main = (page: Page) => page.getByRole('main')
const backButton = (page: Page) => page.getByRole('button', { name: 'Volver atrás' })

test('desde Inicio, «Nuevo flete» vuelve atrás a Inicio y no pasa por Mis fletes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedEmpty(page)
  await page.goto('/')

  await main(page).getByRole('link', { name: 'Nuevo flete', exact: true }).click()
  await expect(page).toHaveURL('/fletes/nuevo')

  await backButton(page).click()
  await expect(page).toHaveURL('/')
})

test('la flecha retrocede paso a paso: Inicio → Mis fletes → Nuevo flete y de vuelta', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedEmpty(page)
  await page.goto('/')

  await main(page).getByRole('link', { name: 'Ver mis fletes', exact: true }).click()
  await expect(page).toHaveURL('/fletes')

  await page
    .getByRole('navigation', { name: 'Navegación principal' })
    .getByRole('link', { name: 'Nuevo flete', exact: true })
    .click()
  await expect(page).toHaveURL('/fletes/nuevo')

  await backButton(page).click()
  await expect(page).toHaveURL('/fletes')

  await backButton(page).click()
  await expect(page).toHaveURL('/')
})

test('desde Inicio, «Ver mis gastos» vuelve atrás a Inicio', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedEmpty(page)
  await page.goto('/')

  await main(page).getByRole('link', { name: 'Ver mis gastos', exact: true }).click()
  await expect(page).toHaveURL('/gastos')

  await backButton(page).click()
  await expect(page).toHaveURL('/')
})

test('abriendo /fletes/nuevo directo, la flecha va al respaldo de Mis fletes', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedEmpty(page)
  await page.goto('/fletes/nuevo')

  await backButton(page).click()
  await expect(page).toHaveURL('/fletes')

  await backButton(page).click()
  await expect(page).toHaveURL('/')
})

test('abriendo /fletes directo, la flecha va al respaldo de Inicio', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedEmpty(page)
  await page.goto('/fletes')

  await backButton(page).click()
  await expect(page).toHaveURL('/')
})

test('abriendo /gastos directo, la flecha va al respaldo de Inicio', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedEmpty(page)
  await page.goto('/gastos')

  await backButton(page).click()
  await expect(page).toHaveURL('/')
})

test('tras guardar un flete nuevo, la flecha no vuelve al formulario', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seedEmpty(page)
  await page.goto('/fletes/nuevo')

  await page.getByLabel('Fecha', { exact: true }).fill('2026-12-15')
  await page.getByLabel('Origen', { exact: true }).fill('Maipú')
  await page.getByLabel('Destino', { exact: true }).fill('Rancagua')
  await page.getByLabel('Producto', { exact: true }).fill('ca-24 Asfalto')
  await main(page).getByRole('button', { name: 'Guardar avance' }).click()

  await expect(page).toHaveURL('/fletes')
  await backButton(page).click()
  await expect(page).toHaveURL('/')
})
