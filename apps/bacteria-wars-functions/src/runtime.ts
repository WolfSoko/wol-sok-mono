/**
 * What the triggers in `triggers/` run on: the app's setup, Firestore, the
 * Realtime Database, the secrets, the feature toggles and the Auth helpers.
 *
 * The setup runs here, at the top, not in `main.ts`: the bundle is ESM, so
 * `main.ts`' re-exports are evaluated before its own statements, and a
 * trigger takes the global options (`setGlobalOptions`) when it is defined.
 * Every trigger module imports this one, so the setup runs before the first
 * function is defined.
 */
import { initializeApp } from 'firebase-admin/app';
import type { Auth, UserRecord } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/logger';
import { defineSecret } from 'firebase-functions/params';
import { setGlobalOptions } from 'firebase-functions/v2';
import { isOwnerRecord } from './admin/command';
import { realtimeOf } from './admin/realtime';
import { remoteTogglesOf } from './admin/toggles';
import {
  checkGoogleLink,
  googleProviderOf,
  playGamesTombstoneId,
  tombstoneId,
} from './admin/tombstones';
import { userRecordOf } from './auth-users';
import type { AccountInfo } from './boards/verify-slice';
import { logCaughtError } from './caught-errors';
import { REGION, RETRY_FOR_MS, RTDB_URL } from './config';
import type { ErasureContext } from './erasure/context';
import { initErrorReports } from './error-reports';
import { tooOldToRetry } from './limits';

// Only in a deployed function. Every handler is wrapped in `withSentry`,
// which reports what it throws and waits for the report.
initErrorReports();
initializeApp();
setGlobalOptions({ region: REGION, maxInstances: 5 });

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

/**
 * The TURN key of Cloudflare Realtime (ADR 0020), `{ id, token }`, which
 * `tools-relay:turn-key` stores: only `refreshRelay` names it.
 */
export const CLOUDFLARE_TURN_KEY = defineSecret('CLOUDFLARE_TURN_KEY');
/** The web OAuth client's secret, for Play Games' server auth codes. */
export const PLAY_GAMES_CLIENT_SECRET = defineSecret(
  'PLAY_GAMES_CLIENT_SECRET'
);

/** The feature toggles in Remote Config, loaded on first use. */
export const toggles = remoteTogglesOf(async () =>
  (await import('firebase-admin/remote-config')).getRemoteConfig()
);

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

/** What an erasure of a deleted account goes by - see `erasePart`. */
export function erasureOf(
  tombstone: string | null,
  now: number = Date.now()
): ErasureContext {
  return { db: db(), realtime, now, tombstone };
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

export const accountCreatedAt = async (uid: string) =>
  (await accountInfo(uid)).createdAt;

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

/** Every account's uid - `stats.recount`. */
export async function accountUids(): Promise<string[]> {
  const uids: string[] = [];
  for await (const user of authUsers()) {
    uids.push(user.uid);
  }
  return uids;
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
