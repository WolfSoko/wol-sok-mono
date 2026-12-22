import { logCaughtError } from '../caught-errors';

/** What deleting an account needs of Auth and the erasure. */
export interface AccountDeletionPorts {
  /**
   * The account's ban tombstone id, null without a Google provider - read
   * while the account still names its Google identity.
   */
  tombstoneOf(uid: string): Promise<string | null>;
  /**
   * Erases every part of the account's data (`erasePlayer`) with its ban
   * tombstones; with `keepBans` the ban itself stays (`ErasureContext`).
   * Throws on a failure.
   */
  erase(
    uid: string,
    tombstone: string | null,
    keepBans: boolean
  ): Promise<void>;
  /** Deletes the Auth account; one already gone counts as deleted. */
  deleteUser(uid: string): Promise<void>;
}

/**
 * Deletes one account - for the player (`deleteOwnAccount`, #3303) and the
 * owner (`player.delete`, #3394): reads its ban tombstone, erases every
 * part of its data but the ban, and only once that succeeded deletes the
 * Auth account. A failed erasure or deletion throws and keeps the account,
 * banned if it was; running it again is safe, as the erasure is
 * idempotent. Then it erases once more, the ban with it: a game still
 * signed in may have brought back with its storage, presence or social
 * writes what the first erasure took. A failure of that second erasure is
 * reported, not thrown, as the account is gone.
 */
export async function deletePlayerAccount(
  ports: AccountDeletionPorts,
  uid: string
): Promise<void> {
  const tombstone = await ports.tombstoneOf(uid);
  await ports.erase(uid, tombstone, true);
  await ports.deleteUser(uid);
  try {
    await ports.erase(uid, tombstone, false);
  } catch (error) {
    logCaughtError('Could not erase a deleted account once more', {
      uid,
      error,
    });
  }
}
