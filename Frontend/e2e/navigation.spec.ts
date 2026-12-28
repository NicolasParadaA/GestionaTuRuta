import { expect, test } from './fixtures'

/**
 * Shell: la barra superior de escritorio conserva sus destinos y ya no ofrece «Nuevo flete» ni
 * «Ver mis fletes», que se abren desde las tarjetas de acción de Inicio (S1).
 *
 * El nombre accesible de la barra se exige en la búsqueda (`name: 'Navegación principal'`): si el
 * `<nav>` pierde su rótulo, la prueba falla en vez de encontrar los enlaces por casualidad.
 */
test('la barra de navegación conserva sus destinos y ya no ofrece los accesos a fletes', async ({
  page,
}) => {
  await page.goto('/fletes')

  const nav = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(nav).toBeVisible()
  await expect(nav.getByRole('link')).toHaveCount(3)
  await expect(nav.getByRole('link', { name: 'Nuevo flete', exact: true })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: 'Ver mis fletes', exact: true })).toHaveCount(0)

  await nav.getByRole('link', { name: 'Menú inicio' }).click()
  await expect(page).toHaveURL('/')
  await expect(nav.getByRole('link', { name: 'Menú inicio' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(nav.getByRole('link', { name: 'Menú inicio' })).toHaveClass(/bg-blue-50/)
  await expect(nav.getByRole('link', { name: 'Menú inicio' })).toHaveClass(/text-blue-700/)

  await nav.getByRole('link', { name: 'Ver mis gastos' }).click()
  await expect(page).toHaveURL('/gastos')
  await expect(nav.getByRole('link', { name: 'Ver mis gastos' })).toHaveAttribute(
    'aria-current',
    'page',
  )

  await nav.getByRole('link', { name: 'Utilidad' }).click()
  await expect(page).toHaveURL('/utilidad')
  await expect(nav.getByRole('link', { name: 'Utilidad' })).toHaveAttribute(
    'aria-current',
    'page',
  )
})
