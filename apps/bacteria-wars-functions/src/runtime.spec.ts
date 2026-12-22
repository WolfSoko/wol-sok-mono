import { erasePlayer } from './erasure/erase';
import { accountDeletion } from './runtime';

jest.mock('./erasure/erase', () => ({ erasePlayer: jest.fn() }));
jest.mock('firebase-admin/firestore', () => ({
  ...jest.requireActual('firebase-admin/firestore'),
  getFirestore: () => ({}),
}));

describe('accountDeletion', () => {
  beforeEach(() => {
    process.env['BAN_TOMBSTONE_KEY'] = 'key';
  });
  afterEach(() => {
    delete process.env['BAN_TOMBSTONE_KEY'];
  });

  it('erases with the ban tombstones, sparing the command that runs it', async () => {
    await accountDeletion('adminCommands/c1').erase('ada', 't-ada', true);

    const [context, uid] = jest.mocked(erasePlayer).mock.calls[0];
    expect(uid).toBe('ada');
    expect(context).toMatchObject({
      tombstone: 't-ada',
      keepBans: true,
      runningCommand: 'adminCommands/c1',
    });
    expect(context.playGamesTombstoneOf?.('p1')).toMatch(/^\S{20,}$/);
  });
});
