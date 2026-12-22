import { findAccounts, type SearchedAccount } from './find-accounts';

const playOnly = (uid: string, displayName?: string): SearchedAccount => ({
  uid,
  displayName,
  providerData: [],
  customClaims: { playGames: true },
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
      { uid: 'u2', name: 'Ada' },
      { uid: 'u1', name: 'adam' },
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
        { uid: 'guest', displayName: 'Ada', providerData: [] },
        playOnly('nameless'),
        playOnly('blank', ' ')
      )
    ).toEqual([]);
  });
});
