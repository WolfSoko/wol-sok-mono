/**
 * The accounts' triggers (ADR 0012): the player's own account deletion
 * (#3303), the erasure of a deleted account, the count of a new one and
 * the clean-up of idle guests. The Auth triggers are 1st-gen functions:
 * 2nd gen has neither.
 */
import { logger } from 'firebase-functions/logger';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import * as v1 from 'firebase-functions/v1';
import {
  ACCOUNT_DELETION_TIMEOUT_S,
  ACCOUNT_DELETIONS,
} from '@wolsok/feat-shared-bacteria-engine/cloud';
import {
  ACCOUNTS_DOC,
  accountsChange,
  countAccount as countAccountOf,
} from '../admin/accounts';
import {
  memberIdsOf,
  type SweptAccount,
  sweepAccounts,
  uncountedOf,
} from '../admin/account-sweep';
import { sweepGuests } from '../admin/guests';
import { tombstoneId } from '../admin/tombstones';
import { deleteUserOf } from '../auth-users';
import { GUEST_CLEANUP_ON, REGION } from '../config';
import type { ErasureContext } from '../erasure/context';
import { runAccountDeletion } from '../erasure/delete-own-account';
import { erasePart, erasePlayer } from '../erasure/erase';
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
 * see `runAccountDeletion`. The deletion's `onDelete` triggers below run
 * once more and find nothing.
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

/**
 * A deleted account's replays forget it and stay, anonymised, for the
 * statistics until they expire (ADR 0012, owner's decision of 2026-10-26) -
 * the `replays` part of `erasePart`. The function keeps its old name, as a
 * renamed one would be deleted and deployed anew.
 */
export const deletePlayerReplays = v1
  .region(REGION)
  .auth.user()
  .onDelete(
    withSentry(async (user) => {
      const counts = await erasePart('replays', erasureOf(null), user.uid);
      logger.info('Replays of a deleted account', { uid: user.uid, ...counts });
    })
  );

/**
 * A deleted account leaves its profile, progress, friends and the other
 * players' lists, the queue, its rooms and invites, and its presence (ADR
 * 0012, owner's decision of 2026-10-26) - the `social` part of `erasePart`.
 */
export const deletePlayerData = v1
  .region(REGION)
  .auth.user()
  .onDelete(
    withSentry(async (user) => {
      const erased = await erasePart('social', erasureOf(null), user.uid);
      logger.info('Personal data of a deleted account', {
        uid: user.uid,
        ...erased,
      });
    })
  );

/**
 * A deleted account leaves the boards, a banned Google account its
 * tombstone - the `account` part of `erasePart`.
 */
export const deletePlayerBoards = v1
  .region(REGION)
  .runWith({ secrets: [BAN_TOMBSTONE_KEY] })
  .auth.user()
  .onDelete(
    withSentry(async (user) => {
      const erased = await erasePart(
        'account',
        {
          ...erasureOf(tombstoneId(BAN_TOMBSTONE_KEY.value(), user)),
          playGamesTombstoneOf,
        },
        user.uid
      );
      logger.info('Board data of a deleted account', {
        uid: user.uid,
        ...erased,
      });
    })
  );

/**
 * A new account is counted, a Google sign-up checked - see `countAccount`.
 * An account already gone is left alone: its deletion may have run first,
 * and counting it would bring its board document back.
 */
export const countAccount = v1
  .region(REGION)
  .runWith({ secrets: [BAN_TOMBSTONE_KEY] })
  .auth.user()
  .onCreate(
    withSentry(async (user) => {
      if ((await userRecord(user.uid)) === null) {
        return;
      }
      const created = user.metadata.creationTime;
      const banned = await countAccountOf(
        db(),
        realtime,
        user.uid,
        {
          createdAt: created ? Date.parse(created) : null,
          tombstone: tombstoneId(BAN_TOMBSTONE_KEY.value(), user),
        },
        Date.now()
      );
      if (banned) {
        logger.info('A new account met its ban tombstone', { uid: user.uid });
      }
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
        countAccountOf(db(), realtime, user.uid, newAccountOf(user), now),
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
