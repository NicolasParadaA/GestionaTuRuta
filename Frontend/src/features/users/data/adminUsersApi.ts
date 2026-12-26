import { currentSessionEpoch, notifyUnauthorized } from '../../../shared/api/sessionEvents'
import {
  fetchRead,
  fetchWrite,
  invalidPayloadError,
  readJsonPayload,
} from '../../../shared/api/http'
import { RequestError } from '../../../shared/api/errors'
import type { AdminUser } from '../domain/adminUsers'
import {
  ADMIN_USERS_ERROR_CODE_HEADER,
  AdminUsersHttpError,
  normalizeAdminUsersErrorCode,
} from './adminUsersErrors'

export const adminUsersEndpoints = {
  list: '/admin/users',
  create: '/admin/users',
  deactivate: (id: string) => `/admin/users/${encodeURIComponent(id)}/deactivate`,
  reactivate: (id: string) => `/admin/users/${encodeURIComponent(id)}/reactivate`,
  resetPassword: (id: string) => `/admin/users/${encodeURIComponent(id)}/reset-password`,
  resendVerification: (id: string) =>
    `/admin/users/${encodeURIComponent(id)}/resend-verification`,
} as const

export type CreateAdminUserInput = {
  name: string
  email: string
  password: string
}

const invalidListMessage = `Failed to list users: GET ${adminUsersEndpoints.list} did not return a user list`
const invalidCreateMessage = `Failed to create user: POST ${adminUsersEndpoints.create} did not return a user`
const invalidDeactivateMessage = 'Failed to deactivate user: POST deactivate did not return a user'
const invalidReactivateMessage = 'Failed to reactivate user: POST reactivate did not return a user'
const invalidResetMessage = 'Failed to reset password: POST reset-password did not return ok'
const invalidResendMessage =
  'Failed to resend verification: POST resend-verification did not return ok'

/** Reads `{ users: [{ id, name, email, role, emailVerified, disabled, createdAt }] }`. */
function asAdminUser(value: unknown): AdminUser | null {
  if (typeof value !== 'object' || value === null) return null

  const record = value as Record<string, unknown>
  const id = record['id']
  const name = record['name']
  const email = record['email']
  const role = record['role']
  const emailVerified = record['emailVerified']
  const disabled = record['disabled']
  const createdAt = record['createdAt']

  if (typeof id !== 'string' || id.trim() === '') return null
  if (typeof name !== 'string') return null
  if (typeof email !== 'string' || email.trim() === '') return null
  if (typeof role !== 'string' || role.trim() === '') return null
  if (typeof emailVerified !== 'boolean') return null
  if (typeof disabled !== 'boolean') return null
  if (typeof createdAt !== 'string') return null

  return { id, name, email, role, emailVerified, disabled, createdAt }
}

function userFromPayload(value: unknown, invalidMessage: string): AdminUser {
  if (typeof value !== 'object' || value === null) throw invalidPayloadError(invalidMessage)
  const user = asAdminUser((value as Record<string, unknown>)['user'])
  if (user === null) throw invalidPayloadError(invalidMessage)
  return user
}

function isOkPayload(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  return (value as Record<string, unknown>)['ok'] === true
}

async function responseErrorMessage(response: Response): Promise<string> {
  try {
    const payload: unknown = await response.json()
    if (typeof payload !== 'object' || payload === null) return ''
    const error = (payload as Record<string, unknown>)['error']
    if (typeof error !== 'object' || error === null) return ''
    const message = (error as Record<string, unknown>)['message']
    return typeof message === 'string' ? message : ''
  } catch {
    return ''
  }
}

/** Builds the HTTP error, preserving the server envelope message and notifying expired sessions. */
async function adminHttpError(
  baseMessage: string,
  response: Response,
  requestEpoch: number,
): Promise<RequestError> {
  if (response.status === 401) notifyUnauthorized(requestEpoch)
  const serverMessage = await responseErrorMessage(response)
  const message = serverMessage === '' ? baseMessage : `${baseMessage}: ${serverMessage}`
  const code = normalizeAdminUsersErrorCode(
    response.headers.get(ADMIN_USERS_ERROR_CODE_HEADER),
  )
  return new AdminUsersHttpError(message, { status: response.status, code })
}

/** Lists accounts from `GET /admin/users` using the same-origin session cookie. */
export async function listAdminUsersFromApi(): Promise<AdminUser[]> {
  const requestEpoch = currentSessionEpoch()
  const response = await fetchRead(adminUsersEndpoints.list, {
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })

  if (!response.ok) {
    throw await adminHttpError(
      `Failed to list users: GET ${adminUsersEndpoints.list} responded ${response.status}`,
      response,
      requestEpoch,
    )
  }

  const payload = await readJsonPayload(response, invalidListMessage)
  if (typeof payload !== 'object' || payload === null) {
    throw invalidPayloadError(invalidListMessage)
  }
  const rawUsers = (payload as Record<string, unknown>)['users']
  if (!Array.isArray(rawUsers)) throw invalidPayloadError(invalidListMessage)

  const users: AdminUser[] = []
  for (const entry of rawUsers) {
    const user = asAdminUser(entry)
    if (user === null) throw invalidPayloadError(invalidListMessage)
    users.push(user)
  }
  return users
}

/** Creates an account with `POST /admin/users`; the API also sends the verification email. */
export async function createAdminUser(input: CreateAdminUserInput): Promise<AdminUser> {
  const requestEpoch = currentSessionEpoch()
  const response = await fetchWrite(adminUsersEndpoints.create, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      name: input.name.trim(),
      email: input.email.trim(),
      password: input.password,
    }),
  })

  if (!response.ok) {
    throw await adminHttpError(
      `Failed to create user: POST ${adminUsersEndpoints.create} responded ${response.status}`,
      response,
      requestEpoch,
    )
  }

  const payload = await readJsonPayload(response, invalidCreateMessage)
  return userFromPayload(payload, invalidCreateMessage)
}

/** Deactivates an account and revokes its sessions. */
export async function deactivateAdminUser(id: string): Promise<AdminUser> {
  const endpoint = adminUsersEndpoints.deactivate(id)
  const requestEpoch = currentSessionEpoch()
  const response = await fetchWrite(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })

  if (!response.ok) {
    throw await adminHttpError(
      `Failed to deactivate user: POST ${endpoint} responded ${response.status}`,
      response,
      requestEpoch,
    )
  }

  const payload = await readJsonPayload(response, invalidDeactivateMessage)
  return userFromPayload(payload, invalidDeactivateMessage)
}

/** Reactivates a disabled account. */
export async function reactivateAdminUser(id: string): Promise<AdminUser> {
  const endpoint = adminUsersEndpoints.reactivate(id)
  const requestEpoch = currentSessionEpoch()
  const response = await fetchWrite(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })

  if (!response.ok) {
    throw await adminHttpError(
      `Failed to reactivate user: POST ${endpoint} responded ${response.status}`,
      response,
      requestEpoch,
    )
  }

  const payload = await readJsonPayload(response, invalidReactivateMessage)
  return userFromPayload(payload, invalidReactivateMessage)
}

/** Sets a new password for the user and revokes their sessions. */
export async function resetAdminUserPassword(id: string, password: string): Promise<void> {
  const endpoint = adminUsersEndpoints.resetPassword(id)
  const requestEpoch = currentSessionEpoch()
  const response = await fetchWrite(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ password }),
  })

  if (!response.ok) {
    throw await adminHttpError(
      `Failed to reset password: POST ${endpoint} responded ${response.status}`,
      response,
      requestEpoch,
    )
  }

  const payload = await readJsonPayload(response, invalidResetMessage)
  if (!isOkPayload(payload)) throw invalidPayloadError(invalidResetMessage)
}

/** Resends the verification email for an unverified account. */
export async function resendAdminUserVerification(id: string): Promise<void> {
  const endpoint = adminUsersEndpoints.resendVerification(id)
  const requestEpoch = currentSessionEpoch()
  const response = await fetchWrite(endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json' },
  })

  if (!response.ok) {
    throw await adminHttpError(
      `Failed to resend verification: POST ${endpoint} responded ${response.status}`,
      response,
      requestEpoch,
    )
  }

  const payload = await readJsonPayload(response, invalidResendMessage)
  if (!isOkPayload(payload)) throw invalidPayloadError(invalidResendMessage)
}
