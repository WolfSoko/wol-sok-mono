import { logger } from 'firebase-functions/logger';
import { reportCaughtErrorsTo } from '../caught-errors';
import {
  type AccountSweepPorts,
  SWEEP_PAGE,
  type SweptAccount,
  sweepAccounts,
} from './account-sweep';

const account = (uid: string): SweptAccount => ({
  uid,
  providerData: [],
  metadata: { creationTime: 'Sat, 12 Dec 2026 12:00:00 GMT' },
});

async function* listed<T>(items: readonly T[]): AsyncGenerator<T> {
  yield* items;
}

/**
 * Ports over a fake Auth (`accounts`) and `boardMembers` (`members`, the
 * counted ones in `counted`), recording what the sweep did.
 */
function portsOf(
  accounts: readonly string[],
  members: readonly string[] = [],
  counted: readonly string[] = []
) {
  const done = { counted: [] as string[], erased: [] as string[], by: 0 };
  const fns = {
    count: jest.fn(async ({ uid }: SweptAccount) => {
      done.counted.push(uid);
      return false;
    }),
    exists: jest.fn(async (uid: string) => accounts.includes(uid)),
    erase: jest.fn(async (uid: string, uncounted: () => void) => {
      done.erased.push(uid);
      uncounted();
    }),
    uncount: jest.fn(async (by: number) => {
      done.by += by;
    }),
    uncounted: jest.fn(async (uids: readonly string[]) =>
      uids.filter((uid) => !counted.includes(uid))
    ),
  };
  const ports: AccountSweepPorts = {
    ...fns,
    users: () => listed(accounts.map(account)),
    members: () => listed(members),
  };
  return { ports, fns, done };
}

afterEach(() => {
  jest.restoreAllMocks();
  reportCaughtErrorsTo(null);
});

describe('sweepAccounts', () => {
  it('counts only the accounts not counted yet', async () => {
    const { ports, done } = portsOf(['ada', 'bob', 'eve'], [], ['bob']);

    expect(await sweepAccounts(ports)).toMatchObject({
      listed: 3,
      counted: 2,
      banned: 0,
    });
    expect(done.counted).toEqual(['ada', 'eve']);
  });

  it('counts no account deleted since the listing', async () => {
    // Counting it would bring its boardMembers back.
    const { ports, fns, done } = portsOf(['ada', 'eve']);
    fns.exists.mockImplementation(async (uid) => uid !== 'eve');

    expect((await sweepAccounts(ports)).counted).toBe(1);
    expect(done.counted).toEqual(['ada']);
  });

  it('notes the accounts their ban tombstone banned', async () => {
    const { ports, fns } = portsOf(['ada', 'eve']);
    fns.count.mockImplementation(async ({ uid }) => uid === 'eve');

    expect(await sweepAccounts(ports)).toMatchObject({
      counted: 2,
      banned: 1,
    });
  });

  it('looks the accounts up a page at a time', async () => {
    const uids = Array.from({ length: SWEEP_PAGE + 1 }, (_, i) => `u${i}`);
    const { ports, fns } = portsOf(uids);

    expect((await sweepAccounts(ports)).counted).toBe(SWEEP_PAGE + 1);
    expect(fns.uncounted.mock.calls.map(([page]) => page.length)).toEqual([
      SWEEP_PAGE,
      1,
    ]);
  });

  it('erases the members whose account is gone and lowers the count once', async () => {
    const { ports, fns, done } = portsOf(['ada'], ['ada', 'gone-1', 'gone-2']);

    expect(await sweepAccounts(ports)).toMatchObject({
      erased: 2,
      uncounted: 2,
    });
    expect(done.erased).toEqual(['gone-1', 'gone-2']);
    expect(fns.uncount).toHaveBeenCalledTimes(1);
    expect(done.by).toBe(2);
  });

  it('keeps a member whose account was made after the listing', async () => {
    const { ports, fns, done } = portsOf(['ada'], ['ada', 'new'], ['ada']);
    fns.exists.mockResolvedValue(true);

    expect((await sweepAccounts(ports)).erased).toBe(0);
    expect(done.erased).toEqual([]);
    expect(fns.exists).toHaveBeenCalledWith('new');
    expect(fns.exists).not.toHaveBeenCalledWith('ada');
  });

  it('goes on past a failure and reports it', async () => {
    jest.spyOn(logger, 'error').mockImplementation(() => undefined);
    const reported: string[] = [];
    reportCaughtErrorsTo((_error, message) => reported.push(message));
    const { ports, fns, done } = portsOf(['ada', 'eve'], ['gone-1', 'gone-2']);
    fns.count.mockImplementation(async ({ uid }) => {
      if (uid === 'ada') {
        throw new Error('boom');
      }
      return false;
    });
    fns.erase.mockImplementation(async (uid, uncounted) => {
      if (uid === 'gone-1') {
        throw new Error('boom');
      }
      done.erased.push(uid);
      uncounted();
    });

    expect(await sweepAccounts(ports)).toEqual({
      listed: 2,
      counted: 1,
      banned: 0,
      erased: 1,
      failed: 2,
      uncounted: 1,
    });
    expect(reported).toEqual([
      'Could not count an account',
      'Could not erase an orphaned member',
    ]);
  });

  it('counts nothing of a page whose members cannot be read', async () => {
    jest.spyOn(logger, 'error').mockImplementation(() => undefined);
    const { ports, fns } = portsOf(['ada', 'eve']);
    fns.uncounted.mockRejectedValue(new Error('boom'));

    expect(await sweepAccounts(ports)).toMatchObject({ counted: 0, failed: 2 });
    expect(fns.count).not.toHaveBeenCalled();
  });

  it('logs a count it cannot lower, and reports none lowered', async () => {
    jest.spyOn(logger, 'error').mockImplementation(() => undefined);
    const { ports, fns } = portsOf([], ['gone']);
    fns.uncount.mockRejectedValue(new Error('boom'));

    expect(await sweepAccounts(ports)).toMatchObject({
      erased: 1,
      uncounted: 0,
    });
  });
});
