import { expect, test } from './fixtures'

/**
 * Shell: la barra superior de escritorio conserva sus destinos, mantiene «Ver mis fletes» y ya no
 * ofrece «Nuevo flete», que se abre desde la tarjeta de acción de Inicio (S1 + corrección).
 *
 * El nombre accesible de la barra se exige en la búsqueda (`name: 'Navegación principal'`): si el
 * `<nav>` pierde su rótulo, la prueba falla en vez de encontrar los enlaces por casualidad.
 */
test('la barra de navegación conserva sus destinos, incluye Ver mis fletes y ya no ofrece Nuevo flete', async ({
  page,
}) => {
  await page.goto('/fletes')

  const nav = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(nav).toBeVisible()
  await expect(nav.getByRole('link')).toHaveCount(5)
  await expect(nav.getByRole('link', { name: 'Nuevo flete', exact: true })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: 'Ver mis fletes', exact: true })).toBeVisible()

  for (const [name, icon] of [
    ['Menú inicio', 'pi-home'],
    ['Ver mis fletes', 'pi-truck'],
    ['Ver mis gastos', 'pi-receipt'],
    ['Créditos', 'pi-credit-card'],
    ['Utilidad', 'pi-chart-line'],
  ] as const) {
    const link = nav.getByRole('link', { name, exact: true })
    const glyph = link.locator('i.pi')
    await expect(glyph).toHaveCount(1)
    await expect(glyph).toHaveClass(new RegExp(`\\b${icon}\\b`))
    await expect(glyph).toHaveAttribute('aria-hidden', 'true')
    await expect(glyph).toBeVisible()
  }

  await nav.getByRole('link', { name: 'Menú inicio' }).click()
  await expect(page).toHaveURL('/')
  await expect(nav.getByRole('link', { name: 'Menú inicio' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(nav.getByRole('link', { name: 'Menú inicio' })).toHaveClass(/bg-blue-50/)
  await expect(nav.getByRole('link', { name: 'Menú inicio' })).toHaveClass(/text-blue-700/)

  await nav.getByRole('link', { name: 'Ver mis fletes' }).click()
  await expect(page).toHaveURL('/fletes')
  await expect(nav.getByRole('link', { name: 'Ver mis fletes' })).toHaveAttribute(
    'aria-current',
    'page',
  )

  await nav.getByRole('link', { name: 'Ver mis gastos' }).click()
  await expect(page).toHaveURL('/gastos')
  await expect(nav.getByRole('link', { name: 'Ver mis gastos' })).toHaveAttribute(
    'aria-current',
    'page',
  )

  await nav.getByRole('link', { name: 'Créditos' }).click()
  await expect(page).toHaveURL('/creditos')
  await expect(nav.getByRole('link', { name: 'Créditos' })).toHaveAttribute(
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
