import { isAccountDeletion } from './account-deletion';

describe('the account deletion command', () => {
  it('takes the envelope alone, with the result beside it', () => {
    expect(isAccountDeletion({ uid: 'a', createdAt: 1, expireAt: 2 })).toBe(
      true
    );
    expect(
      isAccountDeletion({
        uid: 'a',
        createdAt: 1,
        expireAt: 2,
        result: { ok: true },
      })
    ).toBe(true);
  });

  it('refuses an extra field or no object', () => {
    expect(isAccountDeletion({ uid: 'a', target: 'b' })).toBe(false);
    expect(isAccountDeletion('a')).toBe(false);
    expect(isAccountDeletion(null)).toBe(false);
  });
});
