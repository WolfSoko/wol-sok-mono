import type { Auth, UserRecord } from 'firebase-admin/auth';

/**
 * The Auth user, read afresh - null for one that does not exist; other
 * failures throw.
 */
export async function userRecordOf(
  auth: Pick<Auth, 'getUser'>,
  uid: string
): Promise<UserRecord | null> {
  try {
    return await auth.getUser(uid);
  } catch (error) {
    if (isUserNotFound(error)) {
      return null;
    }
    throw error;
  }
}

/**
 * Deletes the Auth user; one that is gone already counts as deleted, so a
 * second delivery of a deletion ends the same. Other failures throw.
 */
export async function deleteUserOf(
  auth: Pick<Auth, 'deleteUser'>,
  uid: string
): Promise<void> {
  try {
    await auth.deleteUser(uid);
  } catch (error) {
    if (!isUserNotFound(error)) {
      throw error;
    }
  }
}

/** Auth's answer for a uid it holds no user of. */
function isUserNotFound(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'auth/user-not-found';
}
