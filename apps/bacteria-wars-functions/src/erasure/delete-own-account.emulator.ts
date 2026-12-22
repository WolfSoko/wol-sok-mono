import { Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions/logger';
import { liftBan } from '../admin/bans';
import { reportCaughtErrorsTo } from '../caught-errors';
import { useEmulatorDb } from '../testing/emulator';
import { erasureAt } from '../testing/erasure';
import { fakeRealtime } from '../testing/fake-realtime';
import type { AccountDeletionPorts } from './delete-account';
import { runAccountDeletion } from './delete-own-account';
import { erasePlayer } from './erase';

/**
 * The player's own account deletion (#3303) against the Firestore
 * emulator (`test-emulator`): the erasure first, keeping the ban, the Auth
 * account after it, then the second erasure that lifts the ban, and the
 * result back on the command. What each part erases is
 * `erasure.emulator.ts`'.
 */
const db = useEmulatorDb();

const DAY = 24 * 3_600_000;
const NOW = Date.UTC(2026, 11, 12, 12);
const ID = 'd1';
const PATH = `accountDeletions/${ID}`;
const COMMAND = { uid: 'ada', createdAt: 1, expireAt: 2, requestedAt: 3 };

const exists = async (path: string) => (await db.doc(path).get()).exists;
const result = async () => (await db.doc(PATH).get()).get('result');

afterEach(() => {
  jest.restoreAllMocks();
  reportCaughtErrorsTo(null);
});

beforeEach(async () => {
  await db.doc(PATH).set(COMMAND);
});

/** Ports that erase for real, on a guest's account, and record the rest. */
function portsOf(
  overrides: Partial<AccountDeletionPorts> = {},
  realtime = fakeRealtime()
) {
  const erase = jest.fn(
    (uid: string, tombstone: string | null, keepBans: boolean) =>
      erasePlayer({ ...erasureAt(db, NOW, realtime), tombstone, keepBans }, uid)
  );
  const deleteUser = jest.fn(async (_uid: string) => undefined);
  return {
    tombstoneOf: async (_uid: string): Promise<string | null> => null,
    ...overrides,
    erase,
    deleteUser,
  };
}

describe('runAccountDeletion', () => {
  it('erases the writer’s data, then deletes the account and answers ok', async () => {
    await db
      .doc('players/ada/storage/bacteria-game.progress')
      .set({ json: '{}' });
    await db.doc('profiles/ada').set({ name: 'Ada' });
    await db.doc('boardMembers/ada').set({ entryIds: {} });
    await db
      .doc('players/bob/storage/bacteria-game.progress')
      .set({ json: '{}' });
    const ports = portsOf();

    expect(await runAccountDeletion(db, ID, COMMAND, 'ada', ports)).toEqual({
      ok: true,
    });

    expect(await exists('players/ada/storage/bacteria-game.progress')).toBe(
      false
    );
    expect(await exists('profiles/ada')).toBe(false);
    expect(await exists('boardMembers/ada')).toBe(false);
    expect(await exists('players/bob/storage/bacteria-game.progress')).toBe(
      true
    );
    expect(ports.deleteUser).toHaveBeenCalledWith('ada');
    expect(await result()).toMatchObject({ ok: true });
  });

  it('reads the ban tombstone before anything is erased or deleted', async () => {
    const order: string[] = [];
    const ports = portsOf({
      tombstoneOf: async () => {
        order.push('tombstone');
        return 't-ada';
      },
    });
    ports.erase.mockImplementation(async (_uid, tombstone, keepBans) => {
      order.push(`erase ${tombstone}${keepBans ? ', keeping the ban' : ''}`);
    });
    ports.deleteUser.mockImplementation(async () => {
      order.push('delete');
    });

    await runAccountDeletion(db, ID, COMMAND, 'ada', ports);

    expect(order).toEqual([
      'tombstone',
      'erase t-ada, keeping the ban',
      'delete',
      'erase t-ada',
    ]);
  });

  it('keeps the account when the erasure fails, answers internal and throws on', async () => {
    jest.spyOn(logger, 'error').mockImplementation(() => undefined);
    const boom = new Error('boom');
    const ports = portsOf();
    ports.erase.mockRejectedValue(boom);

    await expect(
      runAccountDeletion(db, ID, COMMAND, 'ada', ports)
    ).rejects.toBe(boom);

    expect(ports.deleteUser).not.toHaveBeenCalled();
    expect(ports.erase).toHaveBeenCalledTimes(1);
    expect(await result()).toMatchObject({ ok: false, error: 'internal' });
  });

  it('erases once more after the deletion what the game wrote meanwhile', async () => {
    const ports = portsOf();
    // The game, still signed in while the first erasure ran, writes again.
    ports.deleteUser.mockImplementation(async () => {
      await db.doc('profiles/ada').set({ name: 'Ada' });
      await db.doc('boardMembers/ada').set({ activeAt: Timestamp.now() });
    });

    expect(await runAccountDeletion(db, ID, COMMAND, 'ada', ports)).toEqual({
      ok: true,
    });

    expect(await exists('profiles/ada')).toBe(false);
    expect(await exists('boardMembers/ada')).toBe(false);
  });

  it('answers ok and reports it when only the second erasure fails', async () => {
    jest.spyOn(logger, 'error').mockImplementation(() => undefined);
    const reported: string[] = [];
    reportCaughtErrorsTo((_error, message) => reported.push(message));
    const ports = portsOf();
    ports.erase
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('boom'));

    expect(await runAccountDeletion(db, ID, COMMAND, 'ada', ports)).toEqual({
      ok: true,
    });

    expect(ports.deleteUser).toHaveBeenCalledWith('ada');
    expect(reported).toEqual(['Could not erase a deleted account once more']);
    expect(await result()).toMatchObject({ ok: true });
  });

  describe('of a banned account', () => {
    const until = NOW + 30 * DAY;
    const realtime = () => fakeRealtime({ bans: { ada: until } });
    beforeEach(() =>
      db.doc('bans/ada').set({
        since: Timestamp.fromMillis(NOW - DAY),
        until: Timestamp.fromMillis(until),
        reason: 'cheating',
      })
    );
    const tombstoneOf = async () => 't-ada';

    it('lifts the ban once the account is deleted, its tombstone stays', async () => {
      await db.doc('boardMembers/ada').set({ accountCounted: true });
      const mirror = realtime();
      const ports = portsOf({ tombstoneOf }, mirror);

      await runAccountDeletion(db, ID, COMMAND, 'ada', ports);

      expect(await exists('bans/ada')).toBe(false);
      expect(mirror.peek('bans/ada')).toBe(null);
      expect(await exists('moderation/ada')).toBe(false);
      expect(await exists('boardMembers/ada')).toBe(false);
      expect((await db.doc('banTombstones/t-ada').get()).get('reason')).toBe(
        'cheating'
      );
    });

    it('leaves the ban and boardMembers for the sweep when the second erasure fails', async () => {
      jest.spyOn(logger, 'error').mockImplementation(() => undefined);
      await db.doc('boardMembers/ada').set({ accountCounted: true });
      await db.doc('stats/accounts').set({ total: 1 });
      const mirror = realtime();
      const ports = portsOf({ tombstoneOf }, mirror);
      const erase = ports.erase.getMockImplementation();
      ports.erase.mockImplementation(async (uid, tombstone, keepBans) => {
        if (!keepBans) {
          throw new Error('boom');
        }
        await erase?.(uid, tombstone, keepBans);
      });

      expect(await runAccountDeletion(db, ID, COMMAND, 'ada', ports)).toEqual({
        ok: true,
      });

      // accountSweep finds the deleted account by it and erases the rest.
      expect(await exists('boardMembers/ada')).toBe(true);
      expect(await exists('bans/ada')).toBe(true);
      const total = async () =>
        (await db.doc('stats/accounts').get()).get('total');
      expect(await total()).toBe(0);

      // The sweep's erasure of the orphan.
      await erasePlayer(erasureAt(db, NOW, mirror), 'ada');

      expect(await exists('boardMembers/ada')).toBe(false);
      expect(await exists('bans/ada')).toBe(false);
      expect(mirror.peek('bans/ada')).toBe(null);
      expect(await total()).toBe(0);
    });

    it('keeps the ban when the account cannot be deleted', async () => {
      jest.spyOn(logger, 'error').mockImplementation(() => undefined);
      const mirror = realtime();
      const ports = portsOf({ tombstoneOf }, mirror);
      const boom = new Error('boom');
      ports.deleteUser.mockRejectedValue(boom);

      await expect(
        runAccountDeletion(db, ID, COMMAND, 'ada', ports)
      ).rejects.toBe(boom);

      expect((await db.doc('bans/ada').get()).get('reason')).toBe('cheating');
      expect(mirror.peek('bans/ada')).toBe(until);
      expect(ports.erase).toHaveBeenCalledTimes(1);
      expect(await result()).toMatchObject({ ok: false, error: 'internal' });
    });

    it('leaves no tombstone behind when the account stays and is unbanned', async () => {
      jest.spyOn(logger, 'error').mockImplementation(() => undefined);
      await db.doc('playGamesLinks/p1').set({ uid: 'ada' });
      const mirror = realtime();
      const ports = portsOf({ tombstoneOf }, mirror);
      ports.erase.mockImplementation((uid, tombstone, keepBans) =>
        erasePlayer(
          {
            ...erasureAt(db, NOW, mirror),
            tombstone,
            keepBans,
            playGamesTombstoneOf: (playerId) => `pg-${playerId}`,
          },
          uid
        )
      );
      ports.deleteUser.mockRejectedValue(new Error('boom'));
      await expect(
        runAccountDeletion(db, ID, COMMAND, 'ada', ports)
      ).rejects.toThrow('boom');
      expect(await exists('banTombstones/pg-p1')).toBe(true);

      await liftBan(db, mirror, 'ada', 'unban-1', NOW, { tombstone: 't-ada' });

      expect((await db.collection('banTombstones').get()).size).toBe(0);
    });
  });

  it('deletes nobody for another writer', async () => {
    const ports = portsOf();

    expect(await runAccountDeletion(db, ID, COMMAND, 'eve', ports)).toEqual({
      ok: false,
      error: 'not-writer',
    });

    expect(ports.erase).not.toHaveBeenCalled();
    expect(ports.deleteUser).not.toHaveBeenCalled();
  });

  it('refuses a command with a field of its own', async () => {
    const ports = portsOf();
    const data = { ...COMMAND, target: 'bob' };

    expect(await runAccountDeletion(db, ID, data, 'ada', ports)).toEqual({
      ok: false,
      error: 'malformed',
    });

    expect(ports.erase).not.toHaveBeenCalled();
    expect(ports.deleteUser).not.toHaveBeenCalled();
  });
});
