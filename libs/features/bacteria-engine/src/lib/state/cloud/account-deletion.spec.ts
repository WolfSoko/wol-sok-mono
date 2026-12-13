import { isAccountDeletion } from './account-deletion';

describe('the account deletion command', () => {
  const envelope = { uid: 'a', createdAt: 1, expireAt: 2, requestedAt: 3 };

  it('takes the envelope and the time of asking, with the result beside it', () => {
    expect(isAccountDeletion(envelope)).toBe(true);
    expect(isAccountDeletion({ ...envelope, result: { ok: true } })).toBe(true);
  });

  it('refuses a missing time of asking, an extra field or no object', () => {
    expect(isAccountDeletion({ uid: 'a', createdAt: 1, expireAt: 2 })).toBe(
      false
    );
    expect(isAccountDeletion({ ...envelope, requestedAt: '3' })).toBe(false);
    expect(isAccountDeletion({ ...envelope, target: 'b' })).toBe(false);
    expect(isAccountDeletion('a')).toBe(false);
    expect(isAccountDeletion(null)).toBe(false);
  });
});
