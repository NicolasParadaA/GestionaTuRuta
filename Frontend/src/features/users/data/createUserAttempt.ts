import {
  adminUsersErrorMessageOf,
  createUserFailureKindOf,
  createUserReconcileFailedMessage,
  createUserUncertainMessage,
} from './adminUsersErrors'

export type CreateUserAttemptOutcome =
  | { kind: 'created' }
  | { kind: 'error'; message: string; retryBlocked: boolean }

/**
 * Runs one create attempt and decides what the dialog should show.
 *
 * An ambiguous failure never becomes success: even if the refreshed list now contains an
 * account with the same email (pre-existing or newly created without verification), the only
 * honest outcome is an uncertain message telling the admin to review the list before retrying.
 * If reconciliation fails too, retrying stays blocked until the list is actually refreshed.
 */
export async function runCreateUserAttempt(
  create: () => Promise<unknown>,
  reconcile: () => Promise<unknown>,
): Promise<CreateUserAttemptOutcome> {
  try {
    await create()
    return { kind: 'created' }
  } catch (error) {
    if (createUserFailureKindOf(error) !== 'ambiguous') {
      return {
        kind: 'error',
        message: adminUsersErrorMessageOf(error, 'create'),
        retryBlocked: false,
      }
    }
    try {
      await reconcile()
      return {
        kind: 'error',
        message: createUserUncertainMessage,
        retryBlocked: false,
      }
    } catch {
      return {
        kind: 'error',
        message: createUserReconcileFailedMessage,
        retryBlocked: true,
      }
    }
  }
}
