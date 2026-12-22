import {
  FOUND_ACCOUNTS_MAX,
  parseFoundAccounts,
  storedFoundAccounts,
} from './found-accounts';

describe('found accounts', () => {
  it('stores them by name, with their uids and nothing else', () => {
    const matches = [
      { uid: 'u2', name: 'Bob', email: 'private' },
      { uid: 'u3', name: 'Ada' },
      { uid: 'u1', name: 'Ada' },
    ];
    expect(storedFoundAccounts(matches)).toEqual({
      accounts: [
        { uid: 'u1', name: 'Ada' },
        { uid: 'u3', name: 'Ada' },
        { uid: 'u2', name: 'Bob' },
      ],
      uids: ['u1', 'u3', 'u2'],
      total: 3,
    });
  });

  it('names a limited number and counts all', () => {
    const matches = Array.from({ length: FOUND_ACCOUNTS_MAX + 5 }, (_, i) => ({
      uid: `u${i}`,
      name: 'Ada',
    }));
    const stored = storedFoundAccounts(matches);
    expect(stored.accounts).toHaveLength(FOUND_ACCOUNTS_MAX);
    expect(stored.uids).toHaveLength(FOUND_ACCOUNTS_MAX);
    expect(stored.total).toBe(FOUND_ACCOUNTS_MAX + 5);
  });

  it('reads back what was stored, leaving out an unreadable account', () => {
    const stored = storedFoundAccounts([{ uid: 'u1', name: 'Ada' }]);
    expect(parseFoundAccounts(stored)).toEqual({
      accounts: [{ uid: 'u1', name: 'Ada' }],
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
