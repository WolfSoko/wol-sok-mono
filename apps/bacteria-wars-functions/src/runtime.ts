/**
 * What the triggers of several domains in `triggers/` share: Firestore,
 * the Realtime Database, the ban tombstones' key, the Auth helpers, the
 * account deletion and the retry and link checks. Free of side effects: the app's setup is
 * `setup.ts`. What one trigger module alone uses stays in that module.
 */
import type { Auth, UserRecord } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/logger';
import { defineSecret } from 'firebase-functions/params';
import { markDeleted } from './admin/account-sweep';
import { isOwnerRecord } from './admin/command';
import { realtimeOf } from './admin/realtime';
import {
  checkGoogleLink,
  googleProviderOf,
  playGamesTombstoneId,
  tombstoneId,
} from './admin/tombstones';
import { deleteUserOf, userRecordOf } from './auth-users';
import type { AccountInfo } from './boards/verify-slice';
import { logCaughtError } from './caught-errors';
import { RETRY_FOR_MS, RTDB_URL } from './config';
import type { ErasureContext } from './erasure/context';
import type { PlayerDeletionPorts } from './erasure/delete-account';
import { erasePlayer } from './erasure/erase';
import { tooOldToRetry } from './limits';

export const db = () => getFirestore();

/**
 * The Realtime Database, for bans and presence - loaded on first use, like
 * the auth stack, which the other functions never need.
 */
export const realtime = realtimeOf(async () => {
  const { getDatabaseWithUrl } = await import('firebase-admin/database');
  return getDatabaseWithUrl(RTDB_URL);
});

/**
 * The key of the ban tombstones (ADR 0012), in Secret Manager: only the
 * functions that name it in `secrets` can read it.
 */
export const BAN_TOMBSTONE_KEY = defineSecret('BAN_TOMBSTONE_KEY');

/** True, and logged, for a retried event too old to act on. */
export function givesUp(
  fn: string,
  id: string,
  time: string,
  now: number
): boolean {
  const old = tooOldToRetry(Date.parse(time), now);
  if (old) {
    logger.error(
      `${fn} gave up on an event older than ${RETRY_FOR_MS / 60_000} minutes`,
      { id, time }
    );
  }
  return old;
}

/** The tombstone id of a Play Games player, with the server key. */
export function playGamesTombstoneOf(playerId: string): string {
  return playGamesTombstoneId(BAN_TOMBSTONE_KEY.value(), playerId);
}

/**
 * Auth, loaded on first use only: the auth stack is heavy, and most
 * functions never need it.
 */
export async function auth(): Promise<Auth> {
  return (await import('firebase-admin/auth')).getAuth();
}

/** Every Auth user, a thousand a page. */
export async function* authUsers(): AsyncGenerator<UserRecord> {
  const users = await auth();
  let pageToken: string | undefined;
  do {
    const page = await users.listUsers(1000, pageToken);
    yield* page.users;
    pageToken = page.pageToken;
  } while (pageToken !== undefined);
}

/** The Auth user, read afresh - null for one that does not exist. */
export async function userRecord(uid: string): Promise<UserRecord | null> {
  return userRecordOf(await auth(), uid);
}

/**
 * When an account was made and whether it signs in with Google - for the
 * online board's new-account cap and the order of verification.
 */
export async function accountInfo(uid: string): Promise<AccountInfo> {
  const user = await userRecord(uid).catch(() => null);
  const created = user?.metadata.creationTime;
  return {
    createdAt: created ? Date.parse(created) : null,
    google: user !== null && googleProviderOf(user) !== undefined,
  };
}

/**
 * Whether the uid is the owner now (`isOwnerRecord`), read afresh from
 * Auth: a revoked claim stops the next command.
 */
export async function isOwner(uid: string): Promise<boolean> {
  const user = await userRecord(uid).catch(() => null);
  return user !== null && isOwnerRecord(user);
}

/**
 * The account's ban tombstone id (ADR 0012), read afresh from Auth - null
 * without a Google provider, or for an account that is gone. Any other
 * failure throws, so a ban never goes without its tombstone: the command
 * fails, and the owner sends it again.
 */
export async function tombstoneOf(uid: string): Promise<string | null> {
  const user = await userRecord(uid);
  return user === null ? null : tombstoneId(BAN_TOMBSTONE_KEY.value(), user);
}

/**
 * The one-time tombstone check after a guest links Google - see
 * `checkGoogleLink`. A failure is logged, not thrown: the check runs again
 * with the player's next write.
 */
export async function checkLink(uid: string, now: number): Promise<void> {
  try {
    if (await checkGoogleLink(db(), realtime, uid, tombstoneOf, now)) {
      logger.info('A linked Google account met its ban tombstone', { uid });
    }
  } catch (error) {
    logCaughtError('Could not check a Google link', { uid, error });
  }
}

/** What an erasure of a deleted account goes by - see `erasePart`. */
export function erasureOf(
  tombstone: string | null,
  now: number = Date.now()
): ErasureContext {
  return { db: db(), realtime, now, tombstone };
}

/**
 * The deletion of an account on Auth and the game's stores, for
 * `erasure/delete-account.ts` - sparing the command at `runningCommand`. Needs
 * {@link BAN_TOMBSTONE_KEY}.
 */
export function accountDeletion(runningCommand?: string): PlayerDeletionPorts {
  return {
    tombstoneOf,
    erase: (uid, tombstone, keepBans) =>
      erasePlayer(
        {
          ...erasureOf(tombstone),
          playGamesTombstoneOf,
          keepBans,
          runningCommand,
        },
        uid
      ),
    markDeleted: (uid) => markDeleted(db(), uid, Date.now()),
    deleteUser: async (uid) => deleteUserOf(await auth(), uid),
  };
}
