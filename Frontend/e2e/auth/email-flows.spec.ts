import {
  E2E_ADMIN_USER,
  E2E_AUTH_CREDENTIALS,
  E2E_DEFAULT_USER,
  E2E_UNVERIFIED_USER,
  expect,
  loginViaApi,
  readCapturedMail,
  submitLogin,
  test,
  tokenFromMailLink,
} from '../fixtures'

/**
 * T6 (S3, S4): recuperación de contraseña, verificación de correo y bloqueo de cuentas
 * pendientes o desactivadas usando la API real, la cola de correo capturada del servidor E2E y
 * las pantallas públicas de la aplicación.
 */
test.use({ autoLogin: false })

async function userIdByEmail(
  request: Parameters<typeof loginViaApi>[0],
  email: string,
): Promise<string> {
  const response = await request.get('/admin/users')
  expect(response.status()).toBe(200)
  const payload = (await response.json()) as {
    users?: readonly { id: string; email: string }[]
  }
  const user = payload.users?.find((candidate) => candidate.email === email)
  if (user === undefined) throw new Error(`Seeded user not found: ${email}`)
  return user.id
}

test('la recuperación envía el enlace capturado, restablece la contraseña y la anterior deja de servir', async ({
  page,
  request,
}, testInfo) => {
  await page.goto('/login')
  await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click()
  await expect(page).toHaveURL('/recuperar')
  await expect(page.getByRole('heading', { level: 1, name: 'Recuperar contraseña' })).toBeVisible()

  await page.getByLabel('Correo', { exact: true }).fill('sin-correo')
  await page.getByRole('button', { name: 'Enviar enlace', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Ingresa un correo válido.')
  expect(await readCapturedMail(request, testInfo.workerIndex)).toHaveLength(0)

  await page.getByLabel('Correo', { exact: true }).fill(E2E_DEFAULT_USER.email)
  await page.getByRole('button', { name: 'Enviar enlace', exact: true }).click()
  await expect(page.getByRole('status')).toContainText(
    'Si el correo está registrado, te enviamos un enlace para restablecer tu contraseña.',
  )

  const messages = await readCapturedMail(request, testInfo.workerIndex)
  const mail = messages.find((message) => message.to === E2E_DEFAULT_USER.email)
  expect(mail).toBeDefined()
  if (mail === undefined) throw new Error('Password reset mail was not captured')
  expect(mail.subject).toContain('Restablece tu contraseña')
  expect(mail.html).toContain('/restablecer?token=')
  const token = tokenFromMailLink(mail, '/restablecer')

  await page.goto(`/restablecer?token=${encodeURIComponent(token)}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Restablecer contraseña' })).toBeVisible()

  const newPassword = 'nueva-clave-e2e-123'
  await page.getByLabel('Nueva contraseña', { exact: true }).fill(newPassword)
  await page.getByLabel('Confirmar contraseña', { exact: true }).fill('no-coincide-e2e')
  await page.getByRole('button', { name: 'Guardar contraseña', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Las contraseñas no coinciden. Inténtalo de nuevo.')

  await page.getByLabel('Confirmar contraseña', { exact: true }).fill(newPassword)
  await page.getByRole('button', { name: 'Guardar contraseña', exact: true }).click()
  await expect(page.getByRole('status')).toContainText(
    'Tu contraseña se restableció correctamente. Ya puedes iniciar sesión con tu nueva contraseña.',
  )
  await page.getByRole('link', { name: 'Ir a iniciar sesión' }).click()
  await expect(page).toHaveURL('/login')

  await submitLogin(page, E2E_AUTH_CREDENTIALS)
  await expect(page.getByRole('alert')).toHaveText('Correo o contraseña incorrectos')
  await expect(page).toHaveURL('/login')

  await submitLogin(page, { email: E2E_DEFAULT_USER.email, password: newPassword })
  await expect(page).toHaveURL('/')
  await expect(
    page.getByRole('heading', { level: 1, name: `Hola, ${E2E_DEFAULT_USER.name}` }),
  ).toBeVisible()
})

test('una cuenta pendiente no inicia sesión, el reenvío captura el enlace y verificar la habilita', async ({
  page,
  request,
}, testInfo) => {
  await page.goto('/login')
  await submitLogin(page, E2E_UNVERIFIED_USER)
  await expect(page.getByRole('alert')).toHaveText(
    'Debes verificar tu correo antes de iniciar sesión. Revisa tu bandeja de entrada.',
  )
  await expect(page).toHaveURL('/login')

  await loginViaApi(request, E2E_ADMIN_USER)
  const pendingId = await userIdByEmail(request, E2E_UNVERIFIED_USER.email)
  const resend = await request.post(
    `/admin/users/${encodeURIComponent(pendingId)}/resend-verification`,
  )
  expect(resend.status()).toBe(200)

  const messages = await readCapturedMail(request, testInfo.workerIndex)
  const mail = messages.find((message) => message.to === E2E_UNVERIFIED_USER.email)
  expect(mail).toBeDefined()
  if (mail === undefined) throw new Error('Verification mail was not captured')
  expect(mail.subject).toContain('Verifica tu correo')
  expect(mail.html).toContain('/verificar-correo?token=')
  const token = tokenFromMailLink(mail, '/verificar-correo')

  await page.goto(`/verificar-correo?token=${encodeURIComponent(token)}`)
  await expect(page.getByRole('heading', { level: 1, name: 'Verificar correo' })).toBeVisible()
  await expect(page.getByRole('status')).toContainText(
    'Tu correo se verificó correctamente. Ya puedes iniciar sesión.',
  )
  await page.getByRole('link', { name: 'Ir a iniciar sesión' }).click()
  await expect(page).toHaveURL('/login')

  await submitLogin(page, E2E_UNVERIFIED_USER)
  await expect(page).toHaveURL('/')
  await expect(
    page.getByRole('heading', { level: 1, name: `Hola, ${E2E_UNVERIFIED_USER.name}` }),
  ).toBeVisible()
})

test('un enlace de verificación inválido muestra el error es-CL con Reintentar', async ({ page }) => {
  await page.goto('/verificar-correo?token=token-invalido')
  await expect(page.getByRole('heading', { level: 1, name: 'Verificar correo' })).toBeVisible()
  const alert = page.getByRole('alert')
  await expect(
    alert.getByRole('heading', { level: 2, name: 'No pudimos verificar tu correo' }),
  ).toBeVisible()
  await expect(alert).toContainText(
    'El enlace de verificación no es válido o expiró. Pide al administrador que te envíe uno nuevo.',
  )
  await expect(alert.getByRole('button', { name: 'Reintentar', exact: true })).toBeVisible()
})

test('una cuenta desactivada no inicia sesión y muestra el aviso es-CL', async ({
  page,
  request,
}) => {
  await loginViaApi(request, E2E_ADMIN_USER)
  const conductorId = await userIdByEmail(request, E2E_DEFAULT_USER.email)
  const deactivate = await request.post(
    `/admin/users/${encodeURIComponent(conductorId)}/deactivate`,
  )
  expect(deactivate.status()).toBe(200)

  await page.goto('/login')
  await submitLogin(page, E2E_AUTH_CREDENTIALS)
  await expect(page.getByRole('alert')).toHaveText(
    'Tu cuenta está desactivada. Contacta al administrador.',
  )
  await expect(page).toHaveURL('/login')
})
