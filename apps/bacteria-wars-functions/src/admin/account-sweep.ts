import {
  FieldPath,
  type Firestore,
  type QueryDocumentSnapshot,
  Timestamp,
} from 'firebase-admin/firestore';
import { logCaughtError } from '../caught-errors';
import type { ProviderInfo } from './tombstones';

/**
 * The daily account sweep (#3303, spec D2): what the 1st-gen Auth triggers
 * did on an account's creation and deletion, a day late at most. It counts
 * every account `countAccount` has not counted yet and erases the data of
 * every account Auth no longer holds - one the owner deleted in the
 * console, or any other deletion outside the game. It finds those by
 * `boardMembers/{uid}`, which every account gets at its first sweep or its
 * first board write: an account deleted outside the game before either
 * (within a day of its creation, with no progress saved) is not found, and
 * its data stays (spec #3303 D2, accepted). The logic is pure; the ports
 * hold Auth, Firestore and the erasure.
 */

/** Accounts whose `boardMembers` one read takes, and members a page lists. */
export const SWEEP_PAGE = 500;

/**
 * How long after an account's deletion for the owner (`player.delete`,
 * #3394) the sweep leaves it: a game still signed in writes on until its
 * token ends, an hour at most, with an hour to spare.
 */
export const DELETED_REST_MS = 2 * 60 * 60 * 1000;

/** Accounts counted, or orphans erased, at once. */
const PARALLEL = 10;

/** The parts of an Auth user the sweep reads. */
export interface SweptAccount extends ProviderInfo {
  uid: string;
  metadata: { creationTime: string };
}

/** What `sweepAccounts` needs of Auth, Firestore and the erasure. */
export interface AccountSweepPorts {
  /** Every account, page after page as Auth lists them. */
  users(): AsyncIterable<SweptAccount>;
  /** Of these accounts, those whose `boardMembers` notes no `accountCounted`. */
  uncounted(uids: readonly string[]): Promise<string[]>;
  /** Counts the account (`countAccount`); true when its tombstone banned it. */
  count(account: SweptAccount): Promise<boolean>;
  /** Every `boardMembers` id, page after page. */
  members(): AsyncIterable<string>;
  /** Whether Auth holds the account now, read afresh - before a count or an erasure. */
  exists(uid: string): Promise<boolean>;
  /**
   * Erases the account's data (`erasePlayer`) and calls `uncounted` when
   * it claimed the account's decrement of `stats/accounts`, which it
   * leaves to {@link AccountSweepPorts.uncount}.
   */
  erase(uid: string, uncounted: () => void): Promise<void>;
  /** Lowers `stats/accounts` by `by` at once. */
  uncount(by: number): Promise<void>;
}

/** What a sweep did - for the log and the specs. */
export interface AccountSweep {
  /** Accounts Auth listed. */
  listed: number;
  /** Accounts counted now. */
  counted: number;
  /** Of those, how many their ban tombstone banned. */
  banned: number;
  /** Members without an account, erased. */
  erased: number;
  /** Accounts or members whose count or erasure failed: the next run tries again. */
  failed: number;
  /** By how much `stats/accounts` went down. */
  uncounted: number;
}

/**
 * The daily account sweep: goes through every account and counts those
 * not counted yet ({@link SWEEP_PAGE} looked up at a time, each looked up
 * again in Auth first), then through every `boardMembers` document and
 * erases those whose account is gone - looked up again in Auth before, so
 * an account made since the listing stays. A failure is logged and left
 * to the next run: `erasePlayer` deletes `boardMembers` only once every
 * other part went, so the next run finds the orphan again. The account
 * count goes down once, by the decrements the erasures claimed. An
 * account deleted outside the game before any sweep counted it and
 * without a `boardMembers` of its own (no progress saved) is not found:
 * no store lists every account's data but Auth.
 */
export async function sweepAccounts(
  ports: AccountSweepPorts
): Promise<AccountSweep> {
  const sweep: AccountSweep = {
    listed: 0,
    counted: 0,
    banned: 0,
    erased: 0,
    failed: 0,
    uncounted: 0,
  };
  const accounts = new Set<string>();
  for await (const page of pagesOf(ports.users())) {
    sweep.listed += page.length;
    page.forEach((account) => accounts.add(account.uid));
    await countPage(ports, page, sweep);
  }
  let uncounted = 0;
  for await (const page of pagesOf(ports.members())) {
    const orphans = page.filter((uid) => !accounts.has(uid));
    await eachAtOnce(orphans, async (uid) => {
      if (await ports.exists(uid)) {
        return;
      }
      await ports.erase(uid, () => {
        uncounted++;
      });
      sweep.erased++;
    }).then((failed) => {
      sweep.failed += logFailures('Could not erase an orphaned member', failed);
    });
  }
  if (uncounted > 0) {
    try {
      await ports.uncount(uncounted);
      sweep.uncounted = uncounted;
    } catch (error) {
      logCaughtError('Could not lower the account count', {
        by: uncounted,
        error,
      });
    }
  }
  return sweep;
}

/** Counts the accounts of one page that are not counted yet. */
async function countPage(
  ports: AccountSweepPorts,
  page: readonly SweptAccount[],
  sweep: AccountSweep
): Promise<void> {
  let uncounted: Set<string>;
  try {
    uncounted = new Set(await ports.uncounted(page.map(({ uid }) => uid)));
  } catch (error) {
    logCaughtError('Could not read whether accounts are counted', { error });
    sweep.failed += page.length;
    return;
  }
  const failed = await eachAtOnce(
    page.filter(({ uid }) => uncounted.has(uid)),
    async (account) => {
      // One deleted since the listing stays uncounted: counting it would
      // bring its `boardMembers` back.
      if (!(await ports.exists(account.uid))) {
        return;
      }
      const banned = await ports.count(account);
      sweep.counted++;
      if (banned) {
        sweep.banned++;
      }
    }
  );
  sweep.failed += logFailures(
    'Could not count an account',
    failed.map(([account, error]) => [account.uid, error])
  );
}

/**
 * Runs `act` for every item, {@link PARALLEL} at a time, and returns the
 * items that failed with their errors.
 */
async function eachAtOnce<T>(
  items: readonly T[],
  act: (item: T) => Promise<void>
): Promise<[T, unknown][]> {
  const failed: [T, unknown][] = [];
  for (let i = 0; i < items.length; i += PARALLEL) {
    const group = items.slice(i, i + PARALLEL);
    const settled = await Promise.allSettled(group.map(act));
    settled.forEach((result, k) => {
      if (result.status === 'rejected') {
        failed.push([group[k], result.reason]);
      }
    });
  }
  return failed;
}

/** Logs each failure by its uid; how many there were. */
function logFailures(
  message: string,
  failed: readonly [string, unknown][]
): number {
  for (const [uid, error] of failed) {
    logCaughtError(message, { uid, error });
  }
  return failed.length;
}

/** The items in pages of {@link SWEEP_PAGE}. */
async function* pagesOf<T>(items: AsyncIterable<T>): AsyncGenerator<T[]> {
  let page: T[] = [];
  for await (const item of items) {
    page.push(item);
    if (page.length === SWEEP_PAGE) {
      yield page;
      page = [];
    }
  }
  if (page.length > 0) {
    yield page;
  }
}

/**
 * Of these accounts, those whose `boardMembers` notes no `accountCounted`
 * (none at all included) - one read of them all.
 */
export async function uncountedOf(
  db: Firestore,
  uids: readonly string[]
): Promise<string[]> {
  if (uids.length === 0) {
    return [];
  }
  const members = await db.getAll(
    ...uids.map((uid) => db.doc(`boardMembers/${uid}`)),
    { fieldMask: ['accountCounted'] }
  );
  return members
    .filter((member) => member.get('accountCounted') !== true)
    .map((member) => member.id);
}

/**
 * Notes when the owner deletes the account, on its `boardMembers`, which
 * it makes where there is none, so the sweep finds the account.
 */
export async function markDeleted(
  db: Firestore,
  uid: string,
  now: number
): Promise<void> {
  await db
    .doc(`boardMembers/${uid}`)
    .set({ deletedAt: Timestamp.fromMillis(now) }, { merge: true });
}

/**
 * Every `boardMembers` id, {@link SWEEP_PAGE} a query, in id order - but
 * those marked as deleted less than {@link DELETED_REST_MS} ago, which the
 * next sweep takes.
 */
export async function* memberIdsOf(
  db: Firestore,
  now: number
): AsyncGenerator<string> {
  const rested = (member: QueryDocumentSnapshot) => {
    const deletedAt: unknown = member.get('deletedAt');
    return !(
      deletedAt instanceof Timestamp &&
      now - deletedAt.toMillis() < DELETED_REST_MS
    );
  };
  let last: QueryDocumentSnapshot | undefined;
  do {
    let query = db
      .collection('boardMembers')
      .orderBy(FieldPath.documentId())
      .select('deletedAt')
      .limit(SWEEP_PAGE);
    if (last !== undefined) {
      query = query.startAfter(last);
    }
    const page = await query.get();
    yield* page.docs.filter(rested).map((member) => member.id);
    last = page.size === SWEEP_PAGE ? page.docs[page.size - 1] : undefined;
  } while (last !== undefined);
}
