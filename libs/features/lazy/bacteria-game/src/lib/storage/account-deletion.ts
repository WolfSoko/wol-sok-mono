import {
  ACCOUNT_DELETION_REQUESTED_AT,
  ACCOUNT_DELETION_TIMEOUT_S,
  ACCOUNT_DELETION_WINDOW_MS,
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
 * How long the deletion waits for its write: the window the rules take
 * its time of asking in. A write held offline longer is refused when it
 * finally goes out, so `offline` tells the truth: nothing was deleted.
 */
export const ACCOUNT_DELETION_WRITE_MS = ACCOUNT_DELETION_WINDOW_MS;

/**
 * How long it then waits for the functions' answer: as long as the trigger
 * may run, and a cold start on top.
 */
export const ACCOUNT_DELETION_ANSWER_MS =
  (ACCOUNT_DELETION_TIMEOUT_S + 60) * 1000;

/**
 * How far the device's clock may lie from the server's before a refused
 * write is put down to it: half the rules' window, so a refusal for a
 * Google sign-in's age is not taken for one.
 */
const CLOCK_SKEW_MS = ACCOUNT_DELETION_WINDOW_MS / 2;

/** Firestore's answer to a write the rules refuse. */
const PERMISSION_DENIED = 'permission-denied';

/** Whose deletion is asked for, and how to tell a wrong clock. */
export interface DeletionRequest {
  uid: string;
  /** Whether the account signs in with Google. */
  google: boolean;
  /**
   * The device's clock minus the server's in ms, from a fresh ID token -
   * null where it cannot tell.
   */
  clockSkew(): Promise<number | null>;
}

/**
 * Asks the functions to delete `uid`'s account (#3303): a command document
 * `accountDeletions/{id}` in its name with the device's time of asking,
 * whose trigger erases the player's data and then deletes the account.
 * `deleted` once it answered ok; `pending` when it was sent but its answer
 * cannot be read (none while the trigger may run, a failed listener): it
 * may have run. `offline` when the write is not confirmed within the
 * rules' window - a later delivery is refused, so nothing was deleted.
 * A refused write is `clock` for a device clock far off the server's,
 * `sign-in-again` for a Google account (its sign-in older than the rules
 * take), else `failed`, as is the functions' refusal - asking again is
 * harmless. Never rejects.
 */
export async function requestAccountDeletion(
  connection: FirebaseConnection,
  request: DeletionRequest
): Promise<Exclude<DeleteOutcome, 'cancelled' | 'wrong-account'>> {
  const { db, dbSdk } = connection;
  const ref = dbSdk.doc(dbSdk.collection(db, ACCOUNT_DELETIONS));
  const now = Date.now();
  try {
    await writeCommand(
      connection,
      ref,
      {
        ...commandEnvelope(dbSdk, request.uid, now),
        [ACCOUNT_DELETION_REQUESTED_AT]: now,
      },
      ACCOUNT_DELETION_WRITE_MS
    );
  } catch (error) {
    return refusalOf(error, request);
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
    // failed listener): the deletion may have run, so the session ends.
    console.warn('The account deletion got no answer', error);
    return 'pending';
  }
}

/** What a write that did not go through means for the player. */
async function refusalOf(
  error: unknown,
  request: DeletionRequest
): Promise<'offline' | 'clock' | 'sign-in-again' | 'failed'> {
  if (error instanceof TimeoutError) {
    return 'offline';
  }
  if (errorCode(error) === PERMISSION_DENIED) {
    const skew = await request.clockSkew().catch(() => null);
    if (skew !== null && Math.abs(skew) > CLOCK_SKEW_MS) {
      return 'clock';
    }
    // Only a Google sign-in can be too old for the rules.
    if (request.google) {
      return 'sign-in-again';
    }
  }
  console.error('Could not ask for the account deletion', error);
  return 'failed';
}
