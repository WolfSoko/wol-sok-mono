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

/** What the owner's deletion of a player needs beside them. */
export interface PlayerDeletionPorts extends AccountDeletionPorts {
  /**
   * Notes on `boardMembers/{uid}` that the account goes now, so the daily
   * sweep erases it once more (`markDeleted`, `account-sweep.ts`).
   */
  markDeleted(uid: string): Promise<void>;
}

/**
 * Deletes the writer's own account (`deleteOwnAccount`, #3303): erases
 * every part of its data but the ban, and only once that succeeded deletes
 * the Auth account. A failed erasure or deletion throws and keeps the
 * account, banned if it was; running it again is safe, as the erasure is
 * idempotent. Then it erases once more, the ban with it: the game stays
 * signed in until it reads the answer, and its storage, presence or social
 * writes meanwhile may have brought back what the first erasure took. A
 * failure of that second erasure is reported, not thrown, as the account is
 * gone.
 */
export async function deleteOwnPlayer(
  ports: AccountDeletionPorts,
  uid: string
): Promise<void> {
  const tombstone = await eraseBeforeDeletion(ports, uid);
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

/**
 * Deletes a player's account for the owner (`player.delete`, #3394): like
 * {@link deleteOwnPlayer} up to the Auth deletion. The player's game learns
 * nothing of it, and its token writes on for up to an hour, so the second
 * erasure waits for the daily sweep: `markDeleted` leaves it the account,
 * and the ban holds until then. Marked before the deletion, so no failure
 * leaves a deleted account unmarked; on an account that stays, the sweep
 * ignores the mark.
 */
export async function deletePlayerForOwner(
  ports: PlayerDeletionPorts,
  uid: string
): Promise<void> {
  await eraseBeforeDeletion(ports, uid);
  await ports.markDeleted(uid);
  await ports.deleteUser(uid);
}

/** The erasure that keeps the ban; the account's ban tombstone id. */
async function eraseBeforeDeletion(
  ports: AccountDeletionPorts,
  uid: string
): Promise<string | null> {
  const tombstone = await ports.tombstoneOf(uid);
  await ports.erase(uid, tombstone, true);
  return tombstone;
}
