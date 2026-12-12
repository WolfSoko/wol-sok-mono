import {
  ACCOUNT_DELETION_TIMEOUT_S,
  ACCOUNT_DELETIONS,
  parseCommandResult,
} from '@wolsok/feat-shared-bacteria-engine/cloud';
import { TimeoutError } from 'rxjs';
import { commandAnswer, writeCommand } from './command-answer';
import { commandEnvelope } from './command-envelope';
import type { FirebaseConnection } from './firebase-connection';
import type { DeleteOutcome } from './game-account';
import { errorCode } from './retry';

/**
 * How long the deletion waits for its write: an offline device holds it
 * until it is back, and the wait must end.
 */
export const ACCOUNT_DELETION_WRITE_MS = 60_000;

/**
 * How long it then waits for the functions' answer: as long as the trigger
 * may run, and a cold start on top - so `failed` never stands for a
 * deletion that is still running.
 */
export const ACCOUNT_DELETION_ANSWER_MS =
  (ACCOUNT_DELETION_TIMEOUT_S + 60) * 1000;

/** Firestore's answer to a write the rules refuse. */
const PERMISSION_DENIED = 'permission-denied';

/**
 * Asks the functions to delete `uid`'s account (#3303): a command document
 * `accountDeletions/{id}` in its name, whose trigger erases the player's
 * data and then deletes the account. `deleted` once it answered ok;
 * `pending` when it cannot tell yet: the write is not confirmed in time
 * (offline: it goes out once the device is back), or no answer is read
 * after it (none while the trigger may run, or the listener failed); `sign-in-again` when the rules refuse a Google
 * account's (its sign-in older than they take); `failed` on the functions' refusal or a write that failed -
 * asking again is harmless. Never rejects.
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
      ACCOUNT_DELETION_WRITE_MS
    );
  } catch (error) {
    // Offline, Firestore holds the write and sends it once the device is
    // back: the deletion may still run, so the session must end now.
    if (error instanceof TimeoutError) {
      return 'pending';
    }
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
    return 'failed';
  } catch (error) {
    // Sent, but no answer read (none in time, the device went offline, a
    // failed listener): the deletion may have run, so the session must
    // end, as for a held write.
    console.warn('The account deletion got no answer', error);
    return 'pending';
  }
}
