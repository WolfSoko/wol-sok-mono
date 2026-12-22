import { TestBed } from '@angular/core/testing';
import {
  FAKE_AUTH_TIME,
  FakeFirebase,
  fakeToken,
  type FakeUser,
  googleUser,
  guestUser,
  provideFakeGameCloud,
} from '@wolsok/feat-bacteria-cloud/testing';
import { AdminAccessService } from './admin-access.service';

/** A minute after the fake's sign-in. */
const NOW = FAKE_AUTH_TIME + 60_000;

/** Auth with one user, whose token carries `claims`. */
function connect(
  user: FakeUser | null,
  claims: Record<string, unknown> = {},
  tokenOptions: Parameters<typeof fakeToken>[1] = {}
) {
  const fake = new FakeFirebase();
  const auth = fake.auth;
  const token = fakeToken(claims, tokenOptions);
  auth.become(user);
  // The token a Google sign-in as the owner brings, too.
  auth.tokens.set('owner', token);
  if (user !== null) {
    auth.tokens.set(user.uid, token);
  }
  auth.signInWithPopup.mockImplementation(async () =>
    auth.become(googleUser('owner', 'Owner'))
  );
  TestBed.configureTestingModule({
    providers: [provideFakeGameCloud({ firebase: fake.connection() })],
  });
  return auth;
}

const OWNER = { admin: true, email_verified: true };

describe('AdminAccessService', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('grants the owner, read from a fresh token', async () => {
    const auth = connect(googleUser('owner', 'Owner'), OWNER);
    const access = TestBed.inject(AdminAccessService);

    expect(await access.check()).toBe('granted');
    expect(auth.getIdTokenResult).toHaveBeenCalledWith(
      expect.objectContaining({ uid: 'owner' }),
      true
    );
    expect(access.uid()).toBe('owner');
    expect(access.signedInLately(NOW)).toBe(true);
    expect(access.signedInLately(NOW + 3_600_000)).toBe(false);
  });

  it.each([
    ['no admin claim', { email_verified: true }, 'google.com'],
    ['an unverified email', { admin: true }, 'google.com'],
    ['another sign-in provider', OWNER, 'password'],
  ])('refuses %s', async (_, claims, provider) => {
    connect(googleUser('someone', 'Someone'), claims, {
      signInProvider: provider,
    });
    const access = TestBed.inject(AdminAccessService);

    expect(await access.check()).toBe('no-access');
    expect(access.uid()).toBeNull();
  });

  it('asks a guest or nobody to sign in', async () => {
    connect(guestUser('guest'), OWNER);
    expect(await TestBed.inject(AdminAccessService).check()).toBe('signed-out');

    TestBed.resetTestingModule();
    connect(null);
    expect(await TestBed.inject(AdminAccessService).check()).toBe('signed-out');
  });

  it('has nothing to grant without a project', async () => {
    TestBed.configureTestingModule({ providers: [provideFakeGameCloud()] });
    expect(await TestBed.inject(AdminAccessService).check()).toBe('no-project');
  });

  it('signs in with Google, then checks again', async () => {
    const auth = connect(null, OWNER);
    const access = TestBed.inject(AdminAccessService);

    expect(await access.signIn()).toBe(true);
    expect(auth.signInWithPopup).toHaveBeenCalled();
    expect(access.access()).toBe('granted');

    expect(await access.signOut()).toBe(true);
    expect(access.access()).toBe('signed-out');
    expect(access.signedInLately(NOW)).toBe(false);
  });

  it('stays signed in and says so when the sign-out fails (#3431)', async () => {
    const logged = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const auth = connect(googleUser('owner', 'Owner'), OWNER);
    const access = TestBed.inject(AdminAccessService);
    await access.check();
    // Firebase 13.5 rejects signOut() while IndexedDB stays blocked, and
    // keeps the user signed in.
    auth.signOut.mockRejectedValueOnce({ code: 'auth/internal-error' });

    expect(await access.signOut()).toBe(false);
    expect(access.access()).toBe('granted');
    expect(access.signedInLately(NOW)).toBe(true);
    expect(logged).toHaveBeenCalledWith('Could not sign out', {
      code: 'auth/internal-error',
    });
  });

  it('says so when the sign-in fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const auth = connect(null, OWNER);
    auth.signInWithPopup.mockRejectedValueOnce(new Error('closed'));

    expect(await TestBed.inject(AdminAccessService).signIn()).toBe(false);
  });
});
