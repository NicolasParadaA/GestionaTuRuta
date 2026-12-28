import { E2E_DEFAULT_USER, expect, test, type Page } from '../fixtures'
import {
  boxOf,
  currentMonthDate,
  currentMonthName,
  installClock,
  money,
  seedApiTripsWithExpenses,
  seedTrip,
  todayAt,
} from '../support'

const greeting = `Hola, ${E2E_DEFAULT_USER.name}`

/**
 * T6 — Inicio: layout móvil y de escritorio (S6, S7, S9, S10).
 *
 * Cubre el saludo con el usuario de la sesión, la ausencia de placeholders de camión o patente,
 * los accesos con tamaños nativos de Tailwind y el estado vacío en móvil, y el encabezado de
 * escritorio con navegación, subtítulos de escritorio y «Para retomar» en dos columnas. La prueba
 * móvil parte de la API vacía; la de escritorio siembra su borrador por la API.
 *
 * El reloj se fija en diciembre de 2026 al mediodía local, antes de navegar en todas las pruebas.
 */

/** El enlace de una acción de Inicio, buscado dentro del contenido principal. */
const mainLink = (page: Page, name: string) =>
  page.getByRole('main').getByRole('link', { name, exact: true })

test('el inicio móvil con la API vacía muestra identidad, período, acciones con los tamaños nativos de Tailwind, contadores en cero y sin «Para retomar»', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await installClock(page)
  await page.goto('/')

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(greeting)
  await expect(page.getByRole('main').getByText('GestionaTuRuta', { exact: true })).toBeVisible()
  await expect(page.getByRole('main')).not.toContainText('Sin patente')
  await expect(page.getByRole('main')).not.toContainText('Camión')
  await expect(
    page.getByRole('heading', { level: 2, name: '¿Qué quieres hacer hoy?' }),
  ).toBeVisible()

  const newTrip = mainLink(page, 'Nuevo flete')
  await expect(newTrip).toBeVisible()
  await expect(newTrip).toHaveAttribute('href', '/fletes/nuevo')
  await expect(
    page.getByRole('main').getByText('Anota los datos que tengas a mano', { exact: true }),
  ).toBeVisible()

  const tripList = mainLink(page, 'Ver mis fletes')
  await expect(tripList).toBeVisible()
  await expect(tripList).toHaveAttribute('href', '/fletes')
  await expect(
    page.getByRole('main').getByText('0 fletes registrados · 0 en borrador', { exact: true }),
  ).toBeVisible()

  const expenses = mainLink(page, 'Ver mis gastos')
  await expect(expenses).toBeVisible()
  await expect(expenses).toHaveAttribute('href', '/gastos')
  await expect(
    page
      .getByRole('main')
      .getByText(`Combustible y peajes · ${money(0)}`, { exact: true }),
  ).toBeVisible()

  // Los tres accesos usan los tamaños táctiles nativos de Tailwind y no muestran «Para retomar».
  for (const link of [newTrip, tripList, expenses]) {
    const box = await boxOf(link)
    expect(box.height).toBeGreaterThanOrEqual(48)
  }
  await expect(page.getByRole('heading', { name: 'Para retomar' })).toHaveCount(0)

  // Los datos de ejemplo del diseño nunca se muestran: la identidad y el período son dinámicos.
  await expect(page.locator('body')).not.toContainText('Rodrigo')
  await expect(page.locator('body')).not.toContainText('PPU-KL84')
})

test('el inicio de escritorio con fletes de la API muestra contadores, el borrador más reciente en dos columnas y su enlace «Continuar»', async ({
  page,
  request,
}) => {
  const draft = seedTrip({
    id: 'borrador-escritorio',
    updatedAt: todayAt(14, 20),
    date: currentMonthDate,
    origin: 'Maipú',
    destination: '',
    product: 'ca-24 Asfalto',
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [draft])
  await page.goto('/')

  // Barra superior: marca, navegación con las etiquetas del diseño y meta dinámica del perfil.
  await expect(page.getByRole('link', { name: 'GestionaTuRuta' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible()
  await expect(page.getByRole('banner')).not.toContainText('Sin patente')
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Cerrar sesión', exact: true }),
  ).toBeVisible()

  // Encabezado de página de escritorio; la cabecera móvil queda oculta.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(greeting)
  await expect(
    page.getByText(
      'Gestiona tus fletes, cargas de combustible, gastos y abonos desde un solo lugar.',
      { exact: true },
    ),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText('GestionaTuRuta', { exact: true }),
  ).toBeHidden()
  await expect(page.locator('body')).not.toContainText('Sin patente')

  // Subtítulos de escritorio visibles y los de móvil ocultos.
  await expect(
    page.getByRole('main').getByText('1 flete · 1 en borrador', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText(`1 flete registrado · 1 en borrador`, { exact: true }),
  ).toBeHidden()
  await expect(
    page.getByRole('main').getByText(`${currentMonthName} · ${money(0)}`, { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText(`Combustible y peajes · ${money(0)}`, { exact: true }),
  ).toBeHidden()
  await expect(
    page.getByRole('main').getByText(
      'Escribe lo que tengas a mano. El resto puede esperar.',
      { exact: true },
    ),
  ).toHaveCount(0)
  await expect(
    page.getByRole('main').getByText('Anota los datos que tengas a mano', { exact: true }),
  ).toBeHidden()

  // «Para retomar» acompaña a los accesos principales a la derecha, en una columna más angosta.
  const actions = page.getByRole('main').getByRole('region', { name: 'Gestión de fletes' })
  const recent = page.getByRole('main').getByRole('region', { name: 'Flete reciente' })
  await expect(actions).toBeVisible()
  await expect(recent).toBeVisible()
  const actionsBox = await boxOf(actions)
  const recentBox = await boxOf(recent)
  expect(recentBox.x).toBeGreaterThan(actionsBox.x)
  expect(recentBox.width).toBeLessThan(actionsBox.width)

  await expect(
    page.getByRole('main').getByText('Maipú → Por completar', { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByRole('main').getByText('ca-24 Asfalto · Guardado Hoy 14:20', { exact: true }),
  ).toBeVisible()
  const continueLink = mainLink(page, 'Continuar flete')
  await expect(continueLink).toHaveAttribute('href', '/fletes/borrador-escritorio/editar')
  await expect(mainLink(page, 'Continuar')).toHaveCount(0)

  await expect(page.locator('body')).not.toContainText('Rodrigo')
  await expect(page.locator('body')).not.toContainText('PPU-KL84')
})

test('en escritorio la sección principal y las cards mensuales ocupan todo el ancho alineado con la cabecera', async ({
  page,
  request,
}) => {
  const trip = seedTrip({
    id: 'flete-alineacion',
    updatedAt: todayAt(14, 20),
    date: currentMonthDate,
    deliveryDate: currentMonthDate,
    freightValue: 1000000,
    origin: 'Santiago',
    destination: 'Talca',
    product: 'Carga general',
    arrival: '18:00',
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await seedApiTripsWithExpenses(page, request, [trip])
  await page.goto('/')

  const main = page.getByRole('main')
  const homeHeader = main.locator('header').first()
  const actions = main.getByRole('region', { name: 'Gestión de fletes' })
  const monthlyCards = [
    main.getByRole('region', { name: 'Saldo del mes' }),
    main.getByRole('region', { name: 'Gastos del mes' }),
    main.getByRole('region', { name: 'Ganancia del mes' }),
  ]

  const headerBox = await boxOf(homeHeader)
  const actionsBox = await boxOf(actions)
  for (const region of [actions, ...monthlyCards]) {
    await expect(region).toBeVisible()
    const box = await boxOf(region)
    expect(Math.abs(box.x - headerBox.x)).toBeLessThanOrEqual(2)
    expect(Math.abs(box.width - headerBox.width)).toBeLessThanOrEqual(2)
  }
  expect(Math.abs(actionsBox.width - headerBox.width)).toBeLessThanOrEqual(2)
})
