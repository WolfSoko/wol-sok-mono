import { findAccounts, type SearchedAccount } from './find-accounts';

const CREATED = Date.UTC(2026, 9, 1);
const USED = Date.UTC(2026, 11, 1);

const playOnly = (uid: string, displayName?: string): SearchedAccount => ({
  uid,
  displayName,
  providerData: [],
  customClaims: { playGames: true },
  metadata: {
    creationTime: new Date(CREATED).toUTCString(),
    lastSignInTime: new Date(USED).toUTCString(),
  },
});

async function* listed(...users: SearchedAccount[]) {
  yield* users;
}

const find = async (prefix: string, ...users: SearchedAccount[]) =>
  (await findAccounts(listed(...users), prefix)).accounts;

describe('findAccounts', () => {
  it('finds Play-only accounts by the start of their name, whatever its case', async () => {
    const users = [
      playOnly('u1', 'adam'),
      playOnly('u2', 'Ada'),
      playOnly('u3', 'Nevada'),
    ];
    expect(await find(' AD ', ...users)).toEqual([
      { uid: 'u2', name: 'Ada', createdAt: CREATED, activeAt: USED },
      { uid: 'u1', name: 'adam', createdAt: CREATED, activeAt: USED },
    ]);
  });

  it('compares an umlaut in either Unicode form', async () => {
    expect(await find('Jo\u0308r', playOnly('u1', 'J\u00f6rg'))).toHaveLength(
      1
    );
  });

  it('leaves out Google accounts, guests and accounts without a name', async () => {
    expect(
      await find(
        'a',
        { ...playOnly('google', 'Ada'), providerData: [{}] },
        { ...playOnly('guest', 'Ada'), customClaims: undefined },
        playOnly('nameless'),
        playOnly('blank', ' ')
      )
    ).toEqual([]);
  });
});
