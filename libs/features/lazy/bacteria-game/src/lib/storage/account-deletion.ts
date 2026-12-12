import {
  ACCOUNT_DELETIONS,
  parseCommandResult,
} from '@wolsok/feat-shared-bacteria-engine/cloud';
import { commandAnswer, writeCommand } from './command-answer';
import { commandEnvelope } from './command-envelope';
import type { FirebaseConnection } from './firebase-connection';
import type { DeleteOutcome } from './game-account';
import { errorCode } from './retry';

/**
 * How long the deletion waits for its write and then for the functions'
 * answer: a cold start and the erasure of a long-played account fit
 * within it.
 */
export const ACCOUNT_DELETION_ANSWER_MS = 60_000;

/** Firestore's answer to a write the rules refuse. */
const PERMISSION_DENIED = 'permission-denied';

/**
 * Asks the functions to delete `uid`'s account (#3303): a command document
 * `accountDeletions/{id}` in its name, whose trigger erases the player's
 * data and then deletes the account. `deleted` once it answered ok;
 * `sign-in-again` when the rules refuse a Google account's (its sign-in
 * older than they take); `failed` on any other answer or none in time - the command
 * may still run, and asking again is harmless. Never rejects.
 */
export async function requestAccountDeletion(
  connection: FirebaseConnection,
  uid: string,
  google: boolean
): Promise<Exclude<DeleteOutcome, 'cancelled' | 'wrong-account'>> {
  const { db, dbSdk } = connection;
  const ref = dbSdk.doc(dbSdk.collection(db, ACCOUNT_DELETIONS));
  try {
    await writeCommand(
      connection,
      ref,
      { ...commandEnvelope(dbSdk, uid, Date.now()) },
      ACCOUNT_DELETION_ANSWER_MS
    );
  } catch (error) {
    // Only a Google sign-in can be too old for the rules; a guest's or a
    // Play Games player's refusal is nothing they can mend.
    if (google && errorCode(error) === PERMISSION_DENIED) {
      return 'sign-in-again';
    }
    console.error('Could not ask for the account deletion', error);
    return 'failed';
  }
  try {
    const answered = await commandAnswer(
      connection,
      ref,
      ACCOUNT_DELETION_ANSWER_MS
    );
    const result = parseCommandResult(answered.get('result'));
    if (result?.ok === true) {
      return 'deleted';
    }
    console.error('The account deletion was refused', result);
  } catch (error) {
    console.error('The account deletion got no answer', error);
  }
  return 'failed';
}
