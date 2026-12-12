import { logger } from 'firebase-functions/logger';
import { useEmulatorDb } from '../testing/emulator';
import { erasureAt } from '../testing/erasure';
import {
  type AccountDeletionPorts,
  runAccountDeletion,
} from './delete-own-account';
import { erasePlayer } from './erase';

/**
 * The player's own account deletion (#3303) against the Firestore
 * emulator (`test-emulator`): the erasure first, the Auth account after
 * it, and the result back on the command. What each part erases is
 * `erasure.emulator.ts`'.
 */
const db = useEmulatorDb();

const NOW = Date.UTC(2026, 11, 12, 12);
const ID = 'd1';
const PATH = `accountDeletions/${ID}`;
const COMMAND = { uid: 'ada', createdAt: 1, expireAt: 2 };

const exists = async (path: string) => (await db.doc(path).get()).exists;
const result = async () => (await db.doc(PATH).get()).get('result');

afterEach(() => jest.restoreAllMocks());

beforeEach(async () => {
  await db.doc(PATH).set(COMMAND);
});

/** Ports that erase for real, on a guest's account, and record the rest. */
function portsOf(
  overrides: Partial<AccountDeletionPorts> = {}
): AccountDeletionPorts & { deleteUser: jest.Mock; erase: jest.Mock } {
  return {
    tombstoneOf: async () => null,
    erase: jest.fn((uid: string, tombstone: string | null) =>
      erasePlayer({ ...erasureAt(db, NOW), tombstone }, uid)
    ),
    deleteUser: jest.fn(async (_uid: string) => undefined),
    ...overrides,
  } as AccountDeletionPorts & { deleteUser: jest.Mock; erase: jest.Mock };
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
    ports.erase.mockImplementation(async (_uid, tombstone) => {
      order.push(`erase ${tombstone}`);
    });
    ports.deleteUser.mockImplementation(async () => {
      order.push('delete');
    });

    await runAccountDeletion(db, ID, COMMAND, 'ada', ports);

    expect(order).toEqual(['tombstone', 'erase t-ada', 'delete']);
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
    expect(await result()).toMatchObject({ ok: false, error: 'internal' });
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
