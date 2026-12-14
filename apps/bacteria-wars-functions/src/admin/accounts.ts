import {
  banHolds,
  PLAY_GAMES_LINKS,
} from '@wolsok/feat-shared-bacteria-engine/cloud';
import {
  FieldValue,
  type Firestore,
  Timestamp,
} from 'firebase-admin/firestore';
import { boardRefsOf } from '../boards/delete-player';
import { deleteRefs } from '../deletes';
import type { ErasureContext } from '../erasure/context';
import { eraseListed } from '../erasure/erase-listed';
import { settleAll } from '../settle';
import { notedTombstones, readBan } from './bans';
import type { Realtime } from './realtime';
import { scrubAudit, tombstoneData } from './records';
import { applyTombstone } from './tombstones';

/** What `countAccount` reads from the Auth user. */
export interface NewAccount {
  /** When Auth made it, null when it does not say. */
  createdAt: number | null;
  /** Its ban tombstone id, null without a Google provider. */
  tombstone: string | null;
}

/** Where a player's moderation counts and noted tombstones live. */
const MODERATION = 'moderation/{uid}';

/**
 * What the `account` part leaves with `keepBans`, beside the ban: its
 * notes, which an unban of an account that stays reads the tombstones
 * from, and `boardMembers`, by which `accountSweep` finds the account
 * again should the caller's later erasure fail after the Auth deletion.
 */
const KEPT_WITH_THE_BAN = [MODERATION, 'boardMembers/{uid}'];

/** The accounts counter (ADR 0012): `{ total, updatedAt }`. */
export const ACCOUNTS_DOC = 'stats/accounts';

/**
 * A new account (ADR 0012, counted by `accountSweep`, #3303):
 * `stats/accounts` + 1 and `boardMembers/{uid}.accountCreatedAt`, in one
 * transaction that notes `accountCounted`, so a second count of it counts
 * once; and for a
 * Google sign-up the tombstone check, noted as `googleChecked`. True when
 * the tombstone banned it.
 */
export async function countAccount(
  db: Firestore,
  realtime: Realtime,
  uid: string,
  account: NewAccount,
  now: number
): Promise<boolean> {
  const member = db.doc(`boardMembers/${uid}`);
  await db.runTransaction(async (tx) => {
    if ((await tx.get(member)).get('accountCounted') === true) {
      return;
    }
    tx.set(
      member,
      {
        accountCounted: true,
        ...(account.createdAt === null
          ? {}
          : { accountCreatedAt: Timestamp.fromMillis(account.createdAt) }),
      },
      { merge: true }
    );
    tx.set(db.doc(ACCOUNTS_DOC), accountsChange(1, now), { merge: true });
  });
  return account.tombstone === null
    ? false
    : applyTombstone(db, realtime, uid, account.tombstone, now);
}

/**
 * How `stats/accounts` changes: +1 in `countAccount`, -1 in
 * `deleteAccount` for an account `countAccount` counted, and minus
 * the guests a `guestCleanup` batch erased, at once. `stats.recount` sets
 * it exactly.
 */
export function accountsChange(
  by: number,
  now: number
): Record<string, unknown> {
  return {
    total: FieldValue.increment(by),
    updatedAt: Timestamp.fromMillis(now),
  };
}

/**
 * The `account` part of the erasure (ADR 0012, through `erasePart`): what `PLAYER_DATA` lists of it -
 * `boardMembers`, `limits`, `moderation`, `endlessRuns`, `pairs`, the
 * owner's `adminCommands` about it - and its board entries and `dailyRuns`
 * (`boardRefsOf`); scrubs the audit entries about it and lowers `stats/accounts` if `countAccount` counted it - once, as
 * `uncount` claims that first, so a retried or doubled erase lowers it no
 * further (with `uncounted`, the caller lowers it). Both ban documents go
 * once a banned account's tombstone is written - by the id of its Google
 * provider (`tombstone`), its linked Play Games players
 * (`playGamesTombstoneOf`) and those its bans noted - so the ban survives
 * the deletion; with `keepBans` the ban documents, `moderation/{uid}` and
 * `boardMembers/{uid}` stay, every tombstone noted there, for a caller that lifts the ban once
 * the Auth account is gone (and whose account may stay). Runs for banned accounts too: a deletion must erase the
 * player's data. The board entries go first and alone: a failure there
 * throws before `boardMembers` goes, so a retry finds them; any later step
 * throws after the others ran. Returns
 * the documents it deleted.
 */
export async function deleteAccount(
  ctx: ErasureContext,
  uid: string
): Promise<number> {
  const { db, realtime, tombstone, uncounted, keepBans, now } = ctx;
  // What goes with `boardMembers` and `moderation` - read before them.
  const [moderation, boardRefs, playGamesIds] = await Promise.all([
    db.doc(`moderation/${uid}`).get(),
    boardRefsOf(db, uid),
    playGamesTombstonesOf(ctx, uid),
  ]);
  // The entries first: `boardMembers` is the only map to them, so it stays
  // - and with it the count's claim - until they are gone, and a retry
  // finds what a failed delete left.
  const boards = await deleteRefs(db, boardRefs);
  const counted = await uncount(db, uid);
  const ids = new Set([...notedTombstones(moderation.data()), ...playGamesIds]);
  if (tombstone !== null) {
    ids.add(tombstone);
  }
  const [listed] = await settleAll([
    eraseListed(
      ctx,
      uid,
      'account',
      keepBans === true ? { keep: KEPT_WITH_THE_BAN } : {}
    ),
    scrubAudit(db, uid),
    !counted
      ? undefined
      : uncounted === undefined
        ? db.doc(ACCOUNTS_DOC).set(accountsChange(-1, now), { merge: true })
        : uncounted(),
    keepAsTombstones(db, uid, [...ids], now, keepBans === true).then(() =>
      keepBans === true
        ? undefined
        : Promise.all([
            db.doc(`bans/${uid}`).delete(),
            realtime.remove(`bans/${uid}`),
          ])
    ),
  ]);
  return boards + listed;
}

/**
 * The tombstone ids of the Play Games players linked to `uid` (#3175) -
 * read before `eraseListed` takes the links, so a banned player who
 * deletes the account cannot link a new one unbanned.
 */
async function playGamesTombstonesOf(
  { db, playGamesTombstoneOf }: ErasureContext,
  uid: string
): Promise<string[]> {
  if (playGamesTombstoneOf === undefined) {
    return [];
  }
  const links = await db
    .collection(PLAY_GAMES_LINKS)
    .where('uid', '==', uid)
    .get();
  return links.docs.map((link) => playGamesTombstoneOf(link.id));
}

/**
 * Claims the account's decrement of `stats/accounts`: clears
 * `accountCounted` on `boardMembers/{uid}` in a transaction, and is true
 * when it was set. Whoever claims it lowers the count; one that fails to
 * after the claim leaves the count one too high, which `stats.recount`
 * mends.
 */
async function uncount(db: Firestore, uid: string): Promise<boolean> {
  const member = db.doc(`boardMembers/${uid}`);
  return db.runTransaction(async (tx) => {
    if ((await tx.get(member)).get('accountCounted') !== true) {
      return false;
    }
    tx.update(member, { accountCounted: FieldValue.delete() });
    return true;
  });
}

/**
 * Writes a banned account's tombstones (by `ids`) while its ban holds -
 * and with `note` notes them in `moderation/{uid}.tombstones`, as a ban
 * does, so the unban of an account that stays takes them back.
 */
async function keepAsTombstones(
  db: Firestore,
  uid: string,
  ids: readonly string[],
  now: number,
  note: boolean
): Promise<void> {
  const ban = await readBan(db, uid);
  if (ban === null || !banHolds(ban, now) || ids.length === 0) {
    return;
  }
  const batch = db.batch();
  for (const id of ids) {
    batch.set(
      db.doc(`banTombstones/${id}`),
      tombstoneData(ban.until, ban.reason, now)
    );
  }
  if (note) {
    batch.set(
      db.doc(MODERATION.replace('{uid}', uid)),
      { tombstones: FieldValue.arrayUnion(...ids) },
      { merge: true }
    );
  }
  await batch.commit();
}
