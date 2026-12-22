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
 * its time of asking in, and a margin for the round trip that measured the
 * server's time. A write held offline longer is refused when it finally
 * goes out, so `offline` tells the truth: nothing was deleted.
 */
export const ACCOUNT_DELETION_WRITE_MS = ACCOUNT_DELETION_WINDOW_MS + 10_000;

/**
 * How long it then waits for the functions' answer: as long as the trigger
 * may run, and a cold start on top.
 */
export const ACCOUNT_DELETION_ANSWER_MS =
  (ACCOUNT_DELETION_TIMEOUT_S + 60) * 1000;

/** Firestore's answer to a write the rules refuse. */
const PERMISSION_DENIED = 'permission-denied';

/** Auth's answer when the device cannot reach it. */
const NETWORK_ERROR = 'auth/network-request-failed';

/** Whose deletion is asked for, and the server's time to stamp it with. */
export interface DeletionRequest {
  uid: string;
  /** Whether the account signs in with Google. */
  google: boolean;
  /**
   * The device's clock minus the server's in ms, from a freshly fetched ID
   * token; rejects when Auth cannot be reached.
   */
  clockSkew(): Promise<number>;
}

/**
 * Asks the functions to delete `uid`'s account (#3303): a command document
 * `accountDeletions/{id}` in its name, stamped with the time of asking in
 * the server's time (the device's clock corrected by `clockSkew`, so a
 * wrong clock neither refuses the request nor stretches the rules'
 * window), whose trigger erases the player's data and then deletes the
 * account. `deleted` once it answered ok; `pending` when it was sent but
 * its answer cannot be read (none while the trigger may run, a failed
 * listener): it may have run. `offline` when the server's time cannot be
 * fetched, or the write is not confirmed within the rules' window - a
 * later delivery is refused, so nothing was deleted. A refused write is
 * `sign-in-again` for a Google account (its sign-in older than the rules
 * take), else `failed`, as is the functions' refusal - asking again is
 * harmless. Never rejects.
 */
export async function requestAccountDeletion(
  connection: FirebaseConnection,
  request: DeletionRequest
): Promise<Exclude<DeleteOutcome, 'cancelled' | 'wrong-account'>> {
  let skew: number;
  try {
    skew = await request.clockSkew();
  } catch (error) {
    if (errorCode(error) === NETWORK_ERROR) {
      return 'offline';
    }
    console.error('Could not read the server time', error);
    return 'failed';
  }
  const { db, dbSdk } = connection;
  const ref = dbSdk.doc(dbSdk.collection(db, ACCOUNT_DELETIONS));
  const now = Date.now();
  try {
    await writeCommand(
      connection,
      ref,
      {
        ...commandEnvelope(dbSdk, request.uid, now),
        [ACCOUNT_DELETION_REQUESTED_AT]: Math.round(now - skew),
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
function refusalOf(
  error: unknown,
  request: DeletionRequest
): 'offline' | 'sign-in-again' | 'failed' {
  if (error instanceof TimeoutError) {
    return 'offline';
  }
  // Only a Google sign-in can be too old for the rules.
  if (request.google && errorCode(error) === PERMISSION_DENIED) {
    return 'sign-in-again';
  }
  console.error('Could not ask for the account deletion', error);
  return 'failed';
}
