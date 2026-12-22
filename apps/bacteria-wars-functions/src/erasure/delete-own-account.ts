import {
  ACCOUNT_DELETIONS,
  type CommandResult,
  isAccountDeletion,
} from '@wolsok/feat-shared-bacteria-engine/cloud';
import type { Firestore } from 'firebase-admin/firestore';
import { runCommandDocument } from '../commands/run-command-document';
import { type AccountDeletionPorts, deleteOwnPlayer } from './delete-account';

/**
 * Runs `accountDeletions/{id}` (#3303) through `runCommandDocument`, which
 * checks that the writer is the command's `uid`, catches and writes the
 * result back: deletes the writer's account (`deleteOwnPlayer`). One
 * that fails answers `internal`, and the player may ask again. The game
 * stays signed in until it reads the answer. A command with a field of its
 * own answers `malformed`. Allowed while banned, like every deletion. The
 * command itself stays for its result and goes with its `expireAt`.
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
      await deleteOwnPlayer(ports, uid);
      return { ok: true };
    }
  );
}
