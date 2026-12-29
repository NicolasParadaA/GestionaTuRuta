import {
  E2E_ADMIN_USER,
  E2E_AUTH_CREDENTIALS,
  E2E_DEFAULT_USER,
  E2E_UNVERIFIED_USER,
  expect,
  loginThroughUi,
  loginViaApi,
  readCapturedMail,
  test,
  tokenFromMailLink,
  type Locator,
  type Page,
} from '../fixtures'

/**
 * T5/T6 (S3, S6): pantalla «Usuarios» con sesión real de administrador. Cubre listado,
 * validación y errores visibles en es-CL, creación con verificación capturada, desactivar y
 * reactivar con revocación de sesiones, restablecer contraseña, reenviar verificación, bloqueo
 * de auto-desactivación y ausencia de acceso para usuarios no administradores.
 */
test.use({ autoLogin: false })

function rowOf(page: Page, name: string): Locator {
  return page
    .getByRole('article')
    .filter({ has: page.getByRole('heading', { level: 2, name, exact: true }) })
}

async function openAdminUsers(page: Page): Promise<void> {
  await loginThroughUi(page, E2E_ADMIN_USER)
  await expect(
    page.getByRole('heading', { level: 1, name: `Hola, ${E2E_ADMIN_USER.name}` }),
  ).toBeVisible()
  const nav = page.getByRole('navigation', { name: 'Navegación principal' })
  const usersLink = nav.getByRole('link', { name: 'Usuarios' })
  await expect(usersLink).toHaveAttribute('href', '/usuarios')
  const usersIcon = usersLink.locator('i.pi.pi-users')
  await expect(usersIcon).toHaveCount(1)
  await expect(usersIcon).toHaveAttribute('aria-hidden', 'true')
  await expect(usersIcon).toBeVisible()
  await usersLink.click()
  await expect(page).toHaveURL('/usuarios')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Usuarios' }).filter({ visible: true }),
  ).toBeVisible()
}

test('el administrador lista usuarios, ve su acceso en escritorio y móvil y no puede desactivarse a sí mismo', async ({
  page,
}) => {
  await openAdminUsers(page)

  const adminRow = rowOf(page, E2E_ADMIN_USER.name)
  await expect(adminRow).toContainText(E2E_ADMIN_USER.email)
  await expect(adminRow).toContainText('Administrador')
  await expect(adminRow).toContainText('Activo')
  await expect(adminRow).toContainText('Creado')
  await expect(adminRow).toContainText(/\d{1,2} de [a-záéíóú]+ de \d{4}/u)
  await expect(adminRow.getByText('Tu cuenta', { exact: true })).toBeVisible()
  await expect(adminRow.getByRole('button', { name: 'Desactivar', exact: true })).toBeDisabled()
  await expect(adminRow).toContainText(
    'No puedes desactivar tu propia cuenta ni restablecer su contraseña desde aquí.',
  )
  await expect(adminRow.getByRole('button', { name: 'Restablecer contraseña' })).toHaveCount(0)
  await expect(adminRow.getByRole('button', { name: 'Reenviar verificación' })).toHaveCount(0)

  const pendingRow = rowOf(page, E2E_UNVERIFIED_USER.name)
  await expect(pendingRow).toContainText(E2E_UNVERIFIED_USER.email)
  await expect(pendingRow).toContainText('Usuario')
  await expect(pendingRow).toContainText('Pendiente de verificación')
  await expect(
    pendingRow.getByRole('button', { name: 'Reenviar verificación', exact: true }),
  ).toBeVisible()

  await expect(rowOf(page, E2E_DEFAULT_USER.name)).toContainText('Activo')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const mobileUsers = page.getByRole('main').getByRole('link', { name: 'Usuarios', exact: true })
  await expect(mobileUsers).toBeVisible()
  await expect(mobileUsers).toHaveAttribute('href', '/usuarios')
  await mobileUsers.click()
  await expect(page).toHaveURL('/usuarios')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Usuarios' }).filter({ visible: true }),
  ).toBeVisible()
})

test('el administrador crea un usuario con errores es-CL, captura la verificación y el nuevo usuario no entra hasta verificar', async ({
  page,
  request,
}, testInfo) => {
  await openAdminUsers(page)
  await page
    .getByRole('button', { name: 'Nuevo usuario', exact: true })
    .filter({ visible: true })
    .click()

  const dialog = page.getByRole('dialog').filter({ hasText: 'Nuevo usuario' })
  await expect(dialog).toBeVisible()
  const createButton = dialog.getByRole('button', { name: 'Crear usuario', exact: true })

  await createButton.click()
  await expect(dialog.getByRole('alert')).toHaveText('Ingresa el nombre del usuario.')

  await dialog.getByLabel('Nombre', { exact: true }).fill('Nueva Usuaria')
  await dialog.getByLabel('Correo', { exact: true }).fill('correo-invalido')
  await dialog.getByLabel('Contraseña inicial', { exact: true }).fill('clave-nueva-123')
  await createButton.click()
  await expect(dialog.getByRole('alert')).toHaveText('Ingresa un correo válido.')

  await dialog
    .getByLabel('Correo', { exact: true })
    .fill(E2E_DEFAULT_USER.email)
  await createButton.click()
  await expect(dialog.getByRole('alert')).toHaveText('Ya existe una cuenta con este correo.')

  const newUser = {
    name: 'Nueva Usuaria',
    email: 'nueva.usuaria@example.test',
    password: 'clave-nueva-123',
  }
  await dialog.getByLabel('Correo', { exact: true }).fill(newUser.email)
  await createButton.click()

  await expect(dialog).toBeHidden()
  await expect(page.getByRole('status')).toHaveText(
    'Usuario creado. Se envió un correo de verificación.',
  )

  const newRow = rowOf(page, newUser.name)
  await expect(newRow).toContainText(newUser.email)
  await expect(newRow).toContainText('Usuario')
  await expect(newRow).toContainText('Activo')
  await expect(newRow).toContainText('Pendiente de verificación')
  await expect(
    newRow.getByRole('button', { name: 'Reenviar verificación', exact: true }),
  ).toBeVisible()

  const messages = await readCapturedMail(request, testInfo.workerIndex)
  const mail = messages.find((message) => message.to === newUser.email)
  expect(mail).toBeDefined()
  if (mail === undefined) throw new Error('Verification mail was not captured for created user')
  expect(mail.subject).toContain('Verifica tu correo')
  expect(mail.html).toContain('/verificar-correo?token=')
  const token = tokenFromMailLink(mail, '/verificar-correo')

  const blockedLogin = await request.post('/auth/login', {
    data: { email: newUser.email, password: newUser.password },
  })
  expect(blockedLogin.status()).toBe(403)
  expect(await blockedLogin.json()).toEqual({ error: { message: 'Email not verified' } })

  await page.goto(`/verificar-correo?token=${encodeURIComponent(token)}`)
  await expect(page.getByRole('status')).toContainText(
    'Tu correo se verificó correctamente. Ya puedes iniciar sesión.',
  )

  const allowedLogin = await request.post('/auth/login', {
    data: { email: newUser.email, password: newUser.password },
  })
  expect(allowedLogin.status()).toBe(200)
  const allowedPayload = (await allowedLogin.json()) as {
    user?: { email?: string; role?: string; emailVerified?: boolean }
  }
  expect(allowedPayload.user).toMatchObject({
    email: newUser.email,
    role: 'user',
    emailVerified: true,
  })
})

test('el administrador desactiva y reactiva a un usuario y la desactivación revoca sus sesiones', async ({
  page,
  request,
}) => {
  await loginViaApi(request, E2E_AUTH_CREDENTIALS)
  expect((await request.get('/trips')).status()).toBe(200)

  await openAdminUsers(page)
  const conductorRow = rowOf(page, E2E_DEFAULT_USER.name)
  await conductorRow.getByRole('button', { name: 'Desactivar', exact: true }).click()

  const deactivateDialog = page
    .getByRole('dialog')
    .filter({ hasText: `¿Desactivar a ${E2E_DEFAULT_USER.name}?` })
  await expect(deactivateDialog).toBeVisible()
  await expect(deactivateDialog).toContainText(
    'El usuario no podrá iniciar sesión y se cerrarán sus sesiones activas.',
  )
  await deactivateDialog.getByRole('button', { name: 'Sí, desactivar', exact: true }).click()

  await expect(page.getByRole('status')).toHaveText('Usuario desactivado.')
  await expect(conductorRow).toContainText('Inactivo')
  await expect(
    conductorRow.getByRole('button', { name: 'Reactivar', exact: true }),
  ).toBeVisible()
  expect((await request.get('/trips')).status()).toBe(401)

  const disabledLogin = await request.post('/auth/login', {
    data: { email: E2E_DEFAULT_USER.email, password: E2E_DEFAULT_USER.password },
  })
  expect(disabledLogin.status()).toBe(403)
  expect(await disabledLogin.json()).toEqual({ error: { message: 'User is disabled' } })

  await conductorRow.getByRole('button', { name: 'Reactivar', exact: true }).click()
  const reactivateDialog = page
    .getByRole('dialog')
    .filter({ hasText: `¿Reactivar a ${E2E_DEFAULT_USER.name}?` })
  await expect(reactivateDialog).toBeVisible()
  await reactivateDialog.getByRole('button', { name: 'Sí, reactivar', exact: true }).click()

  await expect(page.getByRole('status')).toHaveText('Usuario reactivado.')
  await expect(conductorRow).toContainText('Activo')
  await expect(
    conductorRow.getByRole('button', { name: 'Desactivar', exact: true }),
  ).toBeVisible()

  const reactivatedLogin = await request.post('/auth/login', {
    data: { email: E2E_DEFAULT_USER.email, password: E2E_DEFAULT_USER.password },
  })
  expect(reactivatedLogin.status()).toBe(200)
  expect((await request.get('/trips')).status()).toBe(200)
})

test('el administrador restablece contraseña con revocación de sesiones y reenvía una verificación pendiente', async ({
  page,
  request,
}, testInfo) => {
  await loginViaApi(request, E2E_AUTH_CREDENTIALS)
  expect((await request.get('/trips')).status()).toBe(200)

  await openAdminUsers(page)
  const conductorRow = rowOf(page, E2E_DEFAULT_USER.name)
  await conductorRow
    .getByRole('button', { name: 'Restablecer contraseña', exact: true })
    .click()

  const resetDialog = page
    .getByRole('dialog')
    .filter({ hasText: 'Restablecer contraseña' })
  await expect(resetDialog).toBeVisible()
  const submitReset = resetDialog.getByRole('button', {
    name: 'Guardar nueva contraseña',
    exact: true,
  })
  await resetDialog.getByLabel('Nueva contraseña', { exact: true }).fill('corta')
  await submitReset.click()
  await expect(resetDialog.getByRole('alert')).toHaveText(
    'La contraseña debe tener entre 8 y 128 caracteres.',
  )

  const newPassword = 'clave-reseteada-e2e-123'
  await resetDialog.getByLabel('Nueva contraseña', { exact: true }).fill(newPassword)
  await submitReset.click()
  await expect(resetDialog).toBeHidden()
  await expect(page.getByRole('status')).toHaveText(
    'Contraseña restablecida. Se cerraron las sesiones del usuario.',
  )

  expect((await request.get('/trips')).status()).toBe(401)
  const oldPasswordLogin = await request.post('/auth/login', {
    data: { email: E2E_DEFAULT_USER.email, password: E2E_DEFAULT_USER.password },
  })
  expect(oldPasswordLogin.status()).toBe(401)
  const newPasswordLogin = await request.post('/auth/login', {
    data: { email: E2E_DEFAULT_USER.email, password: newPassword },
  })
  expect(newPasswordLogin.status()).toBe(200)

  const pendingRow = rowOf(page, E2E_UNVERIFIED_USER.name)
  await pendingRow
    .getByRole('button', { name: 'Reenviar verificación', exact: true })
    .click()
  await expect(page.getByRole('status')).toHaveText('Se reenvió el correo de verificación.')

  const messages = await readCapturedMail(request, testInfo.workerIndex)
  const mail = messages.find((message) => message.to === E2E_UNVERIFIED_USER.email)
  expect(mail).toBeDefined()
  if (mail === undefined) throw new Error('Resent verification mail was not captured')
  expect(mail.subject).toContain('Verifica tu correo')
  expect(mail.links.some((link) => link.includes('/verificar-correo?token='))).toBe(true)
})

test('un usuario no administrador no ve Usuarios ni puede entrar a /usuarios', async ({
  page,
  request,
}) => {
  await loginThroughUi(page, E2E_AUTH_CREDENTIALS)
  await expect(
    page.getByRole('heading', { level: 1, name: `Hola, ${E2E_DEFAULT_USER.name}` }),
  ).toBeVisible()

  const nav = page.getByRole('navigation', { name: 'Navegación principal' })
  await expect(nav.getByRole('link', { name: 'Usuarios' })).toHaveCount(0)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Usuarios', exact: true }),
  ).toHaveCount(0)

  await page.goto('/usuarios')
  await expect(page).toHaveURL('/')
  await expect(
    page.getByRole('heading', { level: 1, name: `Hola, ${E2E_DEFAULT_USER.name}` }),
  ).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Usuarios' })).toHaveCount(0)

  await loginViaApi(request, E2E_AUTH_CREDENTIALS)
  const forbidden = await request.get('/admin/users')
  expect(forbidden.status()).toBe(403)
  expect(await forbidden.json()).toEqual({ error: { message: 'Forbidden' } })
})
