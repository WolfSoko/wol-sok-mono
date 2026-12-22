import { Timestamp } from 'firebase-admin/firestore';
import { erasePlayer } from '../erasure/erase';
import { useEmulatorDb } from '../testing/emulator';
import { erasureAt } from '../testing/erasure';
import { fakeRealtime } from '../testing/fake-realtime';
import { ACCOUNTS_DOC, accountsChange, countAccount } from './accounts';
import {
  type AccountSweepPorts,
  DELETED_REST_MS,
  markDeleted,
  memberIdsOf,
  SWEEP_PAGE,
  type SweptAccount,
  sweepAccounts,
  uncountedOf,
} from './account-sweep';

/**
 * The daily account sweep (#3303, spec D2) against the Firestore emulator
 * (`test-emulator`): what the 1st-gen Auth triggers did, a day late at
 * most - the count of a new account with its ban tombstone check, and the
 * erasure of an account deleted outside the game. Auth is a fake; the
 * Realtime Database `fakeRealtime()`.
 */
const db = useEmulatorDb();

const DAY = 24 * 3_600_000;
const NOW = Date.UTC(2026, 11, 14, 3, 11);
const CREATED = Date.UTC(2026, 11, 13, 18);

const exists = async (path: string) => (await db.doc(path).get()).exists;
const total = async () => (await db.doc(ACCOUNTS_DOC).get()).get('total');

/** An account of the fake Auth; `google` gives it a Google provider. */
const account = (uid: string, google = false): SweptAccount => ({
  uid,
  providerData: google ? [{ providerId: 'google.com', uid: `g-${uid}` }] : [],
  metadata: { creationTime: new Date(CREATED).toUTCString() },
});

/** The tombstone id the fake key gives a Google provider uid. */
const tombstoneOf = (user: SweptAccount) =>
  user.providerData.length === 0 ? null : `t-${user.uid}`;

/** The trigger's ports, on the emulator, over the fake Auth `accounts`. */
function portsOf(
  accounts: readonly SweptAccount[],
  realtime = fakeRealtime()
): AccountSweepPorts {
  return {
    users: async function* () {
      yield* accounts;
    },
    uncounted: (uids) => uncountedOf(db, uids),
    count: (user) =>
      countAccount(
        db,
        realtime,
        user.uid,
        {
          createdAt: Date.parse(user.metadata.creationTime),
          tombstone: tombstoneOf(user),
        },
        NOW
      ),
    members: () => memberIdsOf(db, NOW),
    exists: async (uid) => accounts.some((user) => user.uid === uid),
    erase: (uid, uncounted) =>
      erasePlayer({ ...erasureAt(db, NOW, realtime), uncounted }, uid),
    uncount: (by) =>
      db
        .doc(ACCOUNTS_DOC)
        .set(accountsChange(-by, NOW), { merge: true })
        .then(() => undefined),
  };
}

beforeEach(() => db.doc(ACCOUNTS_DOC).set({ total: 1 }));

describe('the account sweep', () => {
  it('counts a new account once, with when it was made', async () => {
    await db.doc('boardMembers/old').set({ accountCounted: true });
    const ports = portsOf([account('old'), account('new')]);

    expect(await sweepAccounts(ports)).toMatchObject({ counted: 1 });
    await sweepAccounts(ports);

    expect(await total()).toBe(2);
    expect((await db.doc('boardMembers/new').get()).data()).toEqual({
      accountCounted: true,
      accountCreatedAt: Timestamp.fromMillis(CREATED),
    });
  });

  it('bans a new Google account its ban tombstone names', async () => {
    await db.doc('banTombstones/t-eve').set({
      until: Timestamp.fromMillis(NOW + 7 * DAY),
      reason: 'cheating',
      expireAt: Timestamp.fromMillis(NOW + 7 * DAY),
    });
    const realtime = fakeRealtime();

    expect(
      await sweepAccounts(portsOf([account('eve', true)], realtime))
    ).toMatchObject({ counted: 1, banned: 1 });

    expect((await db.doc('bans/eve').get()).get('reason')).toBe('cheating');
    expect(realtime.peek('bans/eve')).toBe(NOW + 7 * DAY);
    expect((await db.doc('boardMembers/eve').get()).get('googleChecked')).toBe(
      true
    );
  });

  it('erases an account deleted outside the game and lowers the count', async () => {
    await db.doc('boardMembers/ada').set({ accountCounted: true });
    await db.doc('boardMembers/gone').set({ accountCounted: true });
    await db.doc('profiles/gone').set({ name: 'Gone' });
    await db
      .doc('players/gone/storage/bacteria-game.progress')
      .set({ json: '{}' });
    await db.doc(ACCOUNTS_DOC).set({ total: 2 });

    expect(await sweepAccounts(portsOf([account('ada')]))).toMatchObject({
      erased: 1,
      uncounted: 1,
    });

    expect(await exists('boardMembers/gone')).toBe(false);
    expect(await exists('profiles/gone')).toBe(false);
    expect(await exists('players/gone/storage/bacteria-game.progress')).toBe(
      false
    );
    expect(await exists('boardMembers/ada')).toBe(true);
    expect(await total()).toBe(1);
  });
});

describe('uncountedOf', () => {
  it('names the accounts without a counted member, none at all included', async () => {
    await db.doc('boardMembers/ada').set({ accountCounted: true });
    await db.doc('boardMembers/bob').set({ activeAt: Timestamp.now() });

    expect(await uncountedOf(db, ['ada', 'bob', 'eve'])).toEqual([
      'bob',
      'eve',
    ]);
    expect(await uncountedOf(db, [])).toEqual([]);
  });
});

describe('memberIdsOf', () => {
  it('leaves an account the owner just deleted to the next sweep', async () => {
    await db.doc('boardMembers/fresh').set({ entryIds: {} });
    await markDeleted(db, 'fresh', NOW - DELETED_REST_MS + 1);
    await markDeleted(db, 'rested', NOW - DELETED_REST_MS);

    const listed: string[] = [];
    for await (const id of memberIdsOf(db, NOW)) {
      listed.push(id);
    }

    expect(listed).toEqual(['rested']);
    expect((await db.doc('boardMembers/fresh').get()).get('entryIds')).toEqual(
      {}
    );
  });

  it('lists every member, page after page', async () => {
    const ids = Array.from(
      { length: SWEEP_PAGE + 2 },
      (_, i) => `m${String(i).padStart(4, '0')}`
    );
    const writer = db.bulkWriter();
    for (const id of ids) {
      void writer.set(db.doc(`boardMembers/${id}`), { accountCounted: true });
    }
    await writer.close();

    const listed: string[] = [];
    for await (const id of memberIdsOf(db, NOW)) {
      listed.push(id);
    }

    expect(listed).toEqual(ids);
  });
});
