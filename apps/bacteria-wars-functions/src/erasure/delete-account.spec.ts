import { deletePlayerForOwner } from './delete-account';

/** Ports that note their calls, `failing` one of them. */
function portsOf(failing?: string) {
  const calls: string[] = [];
  const note = async (call: string) => {
    calls.push(call);
    if (call === failing) {
      throw new Error('boom');
    }
  };
  return {
    calls,
    tombstoneOf: async () => 't-ada',
    erase: (uid: string, tombstone: string | null, keepBans: boolean) =>
      note(`erase ${uid} ${tombstone}${keepBans ? ', keeping the ban' : ''}`),
    markDeleted: () => note('mark'),
    deleteUser: () => note('delete'),
  };
}

const ERASE = 'erase ada t-ada, keeping the ban';

describe('deletePlayerForOwner', () => {
  it('erases, marks the account for the sweep and only then deletes it', async () => {
    const ports = portsOf();
    await deletePlayerForOwner(ports, 'ada');
    expect(ports.calls).toEqual([ERASE, 'mark', 'delete']);
  });

  it.each([
    [ERASE, [ERASE]],
    ['mark', [ERASE, 'mark']],
  ])('keeps the account when "%s" fails', async (failing, calls) => {
    const ports = portsOf(failing);
    await expect(deletePlayerForOwner(ports, 'ada')).rejects.toThrow('boom');
    expect(ports.calls).toEqual(calls);
  });
});
