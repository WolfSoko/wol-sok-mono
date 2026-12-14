/**
 * The accounts' triggers (ADR 0012): the player's own account deletion
 * (#3303), the daily sweep that counts new accounts and erases those
 * deleted outside the game, and the clean-up of idle guests. All 2nd gen:
 * 2nd gen has no Auth trigger, so the sweep does what the 1st-gen
 * `auth.user()` triggers did (#3303, spec D2).
 */
import { logger } from 'firebase-functions/logger';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import {
  ACCOUNT_DELETION_TIMEOUT_S,
  ACCOUNT_DELETIONS,
} from '@wolsok/feat-shared-bacteria-engine/cloud';
import { ACCOUNTS_DOC, accountsChange, countAccount } from '../admin/accounts';
import {
  memberIdsOf,
  type SweptAccount,
  sweepAccounts,
  uncountedOf,
} from '../admin/account-sweep';
import { sweepGuests } from '../admin/guests';
import { tombstoneId } from '../admin/tombstones';
import { deleteUserOf } from '../auth-users';
import { GUEST_CLEANUP_ON } from '../config';
import type { ErasureContext } from '../erasure/context';
import { runAccountDeletion } from '../erasure/delete-own-account';
import { erasePlayer } from '../erasure/erase';
import { withSentry } from '../error-reports';
import {
  auth,
  authUsers,
  BAN_TOMBSTONE_KEY,
  db,
  playGamesTombstoneOf,
  realtime,
  tombstoneOf,
  userRecord,
} from '../runtime';
import { commandTrigger } from './command-trigger';

/** What an erasure of a deleted account goes by - see `erasePart`. */
function erasureOf(
  tombstone: string | null,
  now: number = Date.now()
): ErasureContext {
  return { db: db(), realtime, now, tombstone };
}

/**
 * The player's own account deletion (#3303): erases every part of the
 * writer's data, with its ban tombstone, then deletes the Auth account -
 * see `runAccountDeletion`.
 */
export const deleteOwnAccount = commandTrigger(
  {
    document: `${ACCOUNT_DELETIONS}/{id}`,
    memory: '512MiB',
    timeoutSeconds: ACCOUNT_DELETION_TIMEOUT_S,
    secrets: [BAN_TOMBSTONE_KEY],
  },
  { label: 'Account deletion', logEvery: true },
  (id, data, writer) =>
    runAccountDeletion(db(), id, data, writer, {
      tombstoneOf,
      erase: (uid, tombstone, keepBans) =>
        erasePlayer(
          { ...erasureOf(tombstone), playGamesTombstoneOf, keepBans },
          uid
        ),
      deleteUser: async (uid) => deleteUserOf(await auth(), uid),
    })
);

/** What `countAccount` reads of an Auth account. */
function newAccountOf(user: SweptAccount) {
  const created = Date.parse(user.metadata.creationTime);
  return {
    createdAt: Number.isFinite(created) ? created : null,
    tombstone: tombstoneId(BAN_TOMBSTONE_KEY.value(), user),
  };
}

/**
 * Every day at 03:11 UTC, before `guestCleanup` (#3303, spec D2): counts
 * the accounts not counted yet, a Google sign-up checked against its ban
 * tombstone, and erases the data of the accounts deleted outside the game
 * (the console, any Admin SDK call) - see `sweepAccounts`. An orphan's
 * Google identity is gone with its account, so its erasure keeps the ban
 * only by the ids its bans noted and its Play Games links.
 */
export const accountSweep = onSchedule(
  {
    schedule: '11 3 * * *',
    timeZone: 'UTC',
    memory: '512MiB',
    timeoutSeconds: 1800,
    maxInstances: 1,
    retryCount: 0,
    secrets: [BAN_TOMBSTONE_KEY],
  },
  withSentry(async () => {
    const now = Date.now();
    const result = await sweepAccounts({
      users: authUsers,
      uncounted: (uids) => uncountedOf(db(), uids),
      count: (user) =>
        countAccount(db(), realtime, user.uid, newAccountOf(user), now),
      members: () => memberIdsOf(db()),
      exists: async (uid) => (await userRecord(uid)) !== null,
      erase: (uid, uncounted) =>
        erasePlayer(
          { ...erasureOf(null, now), playGamesTombstoneOf, uncounted },
          uid
        ),
      uncount: async (by) => {
        await db()
          .doc(ACCOUNTS_DOC)
          .set(accountsChange(-by, Date.now()), { merge: true });
      },
    });
    logger.info('Accounts swept', result);
  })
);

/**
 * Every day at 03:41 UTC: deletes guest accounts unused for 90 days (ADR
 * 0012, owner's decision of 2026-10-26), their data first - see
 * `sweepGuests`. Off with `GUEST_CLEANUP_ON`.
 */
export const guestCleanup = GUEST_CLEANUP_ON
  ? onSchedule(
      {
        schedule: '41 3 * * *',
        timeZone: 'UTC',
        memory: '512MiB',
        timeoutSeconds: 1800,
        maxInstances: 1,
        retryCount: 0,
      },
      withSentry(async () => {
        const now = Date.now();
        const result = await sweepGuests(
          {
            users: authUsers,
            deleteUsers: async (uids) => (await auth()).deleteUsers([...uids]),
            // A guest has no Google provider, so no ban tombstone.
            erase: (uid, uncounted) =>
              erasePlayer({ ...erasureOf(null, now), uncounted }, uid),
            uncount: async (by) => {
              await db()
                .doc(ACCOUNTS_DOC)
                .set(accountsChange(-by, Date.now()), { merge: true });
            },
            pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
          },
          now
        );
        logger.info('Idle guests deleted', result);
      })
    )
  : undefined;
