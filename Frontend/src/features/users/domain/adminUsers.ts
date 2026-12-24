/** Admin-managed user account as returned by `/admin/users`. */
export type AdminUser = {
  id: string
  name: string
  email: string
  role: string
  emailVerified: boolean
  disabled: boolean
  createdAt: string
}

/** Visible role label and account state derived from the API record. */
export type AdminUserStatus = {
  label: 'Activo' | 'Inactivo'
  pendingVerification: boolean
}

/** Actions the admin screen may offer for a user row. */
export type AdminUserActions = {
  isSelf: boolean
  statusAction: 'deactivate' | 'reactivate' | null
  canResetPassword: boolean
  canResendVerification: boolean
}

export type NewUserInput = {
  name: string
  email: string
  password: string
}

export type NewUserValidation =
  | { ok: true; value: NewUserInput }
  | { ok: false; message: string }

export type PasswordValidation =
  | { ok: true; value: string }
  | { ok: false; message: string }

export const passwordMinLength = 8
export const passwordMaxLength = 128
export const userNameMaxLength = 100

export const invalidNameMessage = 'Ingresa el nombre del usuario.'
export const longNameMessage = `El nombre no puede superar los ${userNameMaxLength} caracteres.`
export const invalidEmailMessage = 'Ingresa un correo válido.'
export const invalidPasswordMessage = `La contraseña debe tener entre ${passwordMinLength} y ${passwordMaxLength} caracteres.`

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u

/** `true` only for the administrator role; the admin API checks the same value. */
export function isAdminRole(role: string | null | undefined): boolean {
  return role === 'admin'
}

/** Whether a session user may open the admin users screen and see its nav item. */
export function canAccessAdminUsers(user: { role: string } | null | undefined): boolean {
  return user !== null && user !== undefined && isAdminRole(user.role)
}

/** Role copy shown in the users list. */
export function roleLabelOf(role: string): 'Administrador' | 'Usuario' {
  return role === 'admin' ? 'Administrador' : 'Usuario'
}

/** Account status copy and whether the email still needs verification. */
export function userStatusOf(
  user: Pick<AdminUser, 'disabled' | 'emailVerified'>,
): AdminUserStatus {
  return {
    label: user.disabled ? 'Inactivo' : 'Activo',
    pendingVerification: !user.emailVerified,
  }
}

/**
 * Actions available for one row of the admin list.
 *
 * The signed-in administrator cannot deactivate their own account (the API also rejects it) and
 * the screen omits self password reset so the admin does not close their own session by mistake.
 */
export function actionsForUser(
  user: Pick<AdminUser, 'id' | 'disabled' | 'emailVerified'>,
  currentUserId: string,
): AdminUserActions {
  const isSelf = user.id === currentUserId
  return {
    isSelf,
    statusAction: isSelf ? null : user.disabled ? 'reactivate' : 'deactivate',
    canResetPassword: !isSelf,
    canResendVerification: !user.emailVerified,
  }
}

export type ResendVerificationState = {
  /** All resend buttons are disabled while any resend request is in flight. */
  disabled: boolean
  /** Only the row that started the request shows the pending spinner. */
  pending: boolean
}

/** UI state for the global resend lock shared by every row. */
export function resendVerificationStateOf(
  userId: string,
  resendingId: string | null,
): ResendVerificationState {
  return {
    disabled: resendingId !== null,
    pending: resendingId === userId,
  }
}

/** Finds the account matching an email after reconciling the list, if it exists. */
export function findCreatedUserByEmail(
  users: readonly AdminUser[],
  email: string,
): AdminUser | null {
  const normalizedEmail = email.trim().toLowerCase()
  return (
    users.find((user) => user.email.trim().toLowerCase() === normalizedEmail) ?? null
  )
}

/** Validates a new user form and trims the name and email before sending them to the API. */
export function validateNewUserInput(input: NewUserInput): NewUserValidation {
  const name = input.name.trim()
  const email = input.email.trim()

  if (name === '') return { ok: false, message: invalidNameMessage }
  if (name.length > userNameMaxLength) return { ok: false, message: longNameMessage }
  if (!emailPattern.test(email)) return { ok: false, message: invalidEmailMessage }

  const passwordCheck = validatePassword(input.password)
  if (!passwordCheck.ok) return passwordCheck

  return { ok: true, value: { name, email, password: input.password } }
}

/** Validates a password against the API limits (8 to 128 characters). */
export function validatePassword(password: string): PasswordValidation {
  if (password.length < passwordMinLength || password.length > passwordMaxLength) {
    return { ok: false, message: invalidPasswordMessage }
  }
  return { ok: true, value: password }
}

const createdDateFormat = new Intl.DateTimeFormat('es-CL', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

/** Creation date in es-CL, or `''` when the API timestamp is not readable. */
export function formatCreatedAt(createdAt: string): string {
  const parsed = new Date(createdAt)
  return Number.isNaN(parsed.getTime()) ? '' : createdDateFormat.format(parsed)
}
