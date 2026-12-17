import {
  ACCOUNT_DELETIONS,
  type CommandResult,
  isAccountDeletion,
} from '@wolsok/feat-shared-bacteria-engine/cloud';
import type { Firestore } from 'firebase-admin/firestore';
import { logCaughtError } from '../caught-errors';
import { runCommandDocument } from '../commands/run-command-document';

/** What the player's own account deletion needs besides Firestore. */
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
 * Runs `accountDeletions/{id}` (#3303) through `runCommandDocument`, which
 * checks that the writer is the command's `uid`, catches and writes the
 * result back: reads the account's ban tombstone, erases every part of its
 * data but the ban, and only once that succeeded deletes the Auth account
 * - a failed erasure or deletion keeps the account, banned if it was,
 * answers `internal`, and the player may ask again (the erasure is
 * idempotent). Then it erases once more, the ban with it: the game stays
 * signed in until it reads the answer, and its storage, presence or
 * social writes meanwhile may have brought back what the first erasure
 * took. A failure of that second erasure is reported and still answers
 * `ok`, as the account is gone. A command with a field of its own answers
 * `malformed`. Allowed while banned, like every deletion. The command
 * itself stays for its result and goes with its `expireAt`.
 */
export function runAccountDeletion(
  db: Firestore,
  commandId: string,
  data: Record<string, unknown>,
  authId: string | undefined,
  ports: AccountDeletionPorts
): Promise<CommandResult | null> {
  return runCommandDocument(
    db,
    `${ACCOUNT_DELETIONS}/${commandId}`,
    data,
    authId,
    async (uid) => {
      if (!isAccountDeletion(data)) {
        return { ok: false, error: 'malformed' };
      }
      const tombstone = await ports.tombstoneOf(uid);
      await ports.erase(uid, tombstone, true);
      await ports.deleteUser(uid);
      await eraseOnceMore(ports, uid, tombstone);
      return { ok: true };
    }
  );
}

/** The erasure after the Auth deletion, the ban with it; a failure is reported. */
async function eraseOnceMore(
  ports: AccountDeletionPorts,
  uid: string,
  tombstone: string | null
): Promise<void> {
  try {
    await ports.erase(uid, tombstone, false);
  } catch (error) {
    logCaughtError('Could not erase a deleted account once more', {
      uid,
      error,
    });
  }
}
