import {
  FOUND_ACCOUNTS_MAX,
  parseFoundAccounts,
  storedFoundAccounts,
} from './found-accounts';

const account = (uid: string, name: string) => ({
  uid,
  name,
  createdAt: 1,
  activeAt: null,
});

describe('found accounts', () => {
  it('stores them by name, with their uids and nothing else', () => {
    const matches = [
      { ...account('u2', 'Bob'), email: 'private' },
      account('u3', 'Ada'),
      account('u1', 'Ada'),
    ];
    expect(storedFoundAccounts(matches)).toEqual({
      accounts: [
        account('u1', 'Ada'),
        account('u3', 'Ada'),
        account('u2', 'Bob'),
      ],
      uids: ['u1', 'u3', 'u2'],
      total: 3,
    });
  });

  it('names a limited number and counts all', () => {
    const matches = Array.from({ length: FOUND_ACCOUNTS_MAX + 5 }, (_, i) =>
      account(`u${i}`, 'Ada')
    );
    const stored = storedFoundAccounts(matches);
    expect(stored.accounts).toHaveLength(FOUND_ACCOUNTS_MAX);
    expect(stored.uids).toHaveLength(FOUND_ACCOUNTS_MAX);
    expect(stored.total).toBe(FOUND_ACCOUNTS_MAX + 5);
  });

  it('reads back what was stored, leaving out an unreadable account', () => {
    const stored = storedFoundAccounts([account('u1', 'Ada')]);
    expect(parseFoundAccounts(stored)).toEqual({
      accounts: [account('u1', 'Ada')],
      total: 1,
    });
    expect(
      parseFoundAccounts({
        accounts: [null, { uid: 'a/b', name: 'x' }, { uid: 'u1' }],
        total: 3,
      })
    ).toEqual({ accounts: [], total: 3 });
  });

  it.each([undefined, null, [], {}, { accounts: [] }, { total: 1 }])(
    'reads nothing from %j',
    (value) => {
      expect(parseFoundAccounts(value)).toBeNull();
    }
  );
});
