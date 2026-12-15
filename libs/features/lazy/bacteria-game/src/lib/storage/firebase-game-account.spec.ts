import { firstValueFrom } from 'rxjs';
import {
  type FakeFirebaseAuth,
  type FakeToken,
  playGamesToken,
  fakeToken,
  googleUser,
  guestUser,
  playGamesUser,
} from '../../testing/fake-firebase-auth';
import {
  FakeFirebase,
  settleSnapshots as settle,
} from '../../testing/fake-firebase-sdk';
import {
  ACCOUNT_DELETION_ANSWER_MS,
  ACCOUNT_DELETION_WRITE_MS,
} from './account-deletion';
import { FirebaseGameAccount } from './firebase-game-account';
import type { PlayerSwitch } from './game-account';

/** The token of the owner: the claim, a verified email, a Google sign-in. */
const OWNER_TOKEN = fakeToken({ admin: true, email_verified: true });

describe('FirebaseGameAccount', () => {
  let auth: FakeFirebaseAuth;
  let firebase: FakeFirebase;
  let account: FirebaseGameAccount;
  let switches: PlayerSwitch[];

  beforeEach(async () => {
    const fake = new FakeFirebase();
    firebase = fake;
    auth = fake.auth;
    account = new FirebaseGameAccount(fake.connection());
    switches = [];
    account.players.subscribe((player) => switches.push(player));
    await settle();
  });

  it('plays as a guest without asking', () => {
    expect(switches).toEqual([{ playerId: 'guest-1', adoptsGuest: false }]);
    expect(account.profile()).toEqual({ guest: true, name: null });
  });

  it('knows the next player already when a switch is told', async () => {
    const seen: (string | null)[] = [];
    account.players.subscribe(() =>
      firstValueFrom(account.playerIds).then((id) => seen.push(id))
    );

    auth.become(guestUser('guest-9'));
    await settle();

    expect(seen).toEqual(['guest-1', 'guest-9']);
  });

  it('keeps the player when a guest signs in to a new Google account', async () => {
    auth.linkWithPopup.mockResolvedValue({
      user: googleUser('guest-1', 'Ada'),
    });

    expect(await account.signIn()).toBe('signed-in');

    expect(switches).toHaveLength(1);
    expect(account.profile()).toEqual({ guest: false, name: 'Ada' });
  });

  it('lets a Google account that played elsewhere take over and adopt the guest', async () => {
    auth.linkWithPopup.mockRejectedValue({
      code: 'auth/credential-already-in-use',
      credential: 'ada',
    });

    expect(await account.signIn()).toBe('signed-in');

    expect(switches.at(-1)).toEqual({ playerId: 'ada', adoptsGuest: true });
  });

  describe('the Play Games sign-in', () => {
    it('makes the guest a signed-in player, without a switch', async () => {
      expect(
        await account.signInWithToken(playGamesToken('guest-1'), 'guest-1')
      ).toBe(true);
      await settle();

      expect(switches).toEqual([{ playerId: 'guest-1', adoptsGuest: false }]);
      expect(account.profile()).toEqual({
        guest: false,
        name: 'Player guest-1',
      });
    });

    it('lets the account of the player take over and adopt the guest', async () => {
      expect(
        await account.signInWithToken(playGamesToken('ada'), 'guest-1')
      ).toBe(true);

      expect(switches.at(-1)).toEqual({ playerId: 'ada', adoptsGuest: true });
    });

    it('adopts nothing at a later switch after a same-account token', async () => {
      await account.signInWithToken(playGamesToken('guest-1'), 'guest-1');
      await account.signOut();
      await settle();

      expect(switches.at(-1)).toEqual({
        playerId: 'guest-2',
        adoptsGuest: false,
      });
    });

    it('refuses a token Auth refuses', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      auth.signInWithCustomToken.mockRejectedValueOnce({
        code: 'auth/invalid-custom-token',
      });
      expect(
        await account.signInWithToken(playGamesToken('ada'), 'guest-1')
      ).toBe(false);
      expect(switches).toHaveLength(1);
    });

    it('drops a token that arrives after the player changed', async () => {
      auth.become(googleUser('g', 'Ada'));
      await settle();

      expect(
        await account.signInWithToken(playGamesToken('ada'), 'guest-1')
      ).toBe(false);
      expect(auth.signInWithCustomToken).not.toHaveBeenCalled();
      expect(switches.at(-1)).toEqual({ playerId: 'g', adoptsGuest: false });
    });

    it('keeps the session of a player signed in to the same account', async () => {
      auth.become(googleUser('guest-1', 'Ada'));

      expect(
        await account.signInWithToken(playGamesToken('guest-1'), 'guest-1')
      ).toBe(false);
      expect(auth.signInWithCustomToken).not.toHaveBeenCalled();
    });

    it('links Google to the account of a Play Games player', async () => {
      auth.become(playGamesUser('guest-1', 'PlayAda'));
      auth.linkWithPopup.mockResolvedValue({
        user: googleUser('guest-1', 'Ada'),
      });

      expect(await account.signIn()).toBe('signed-in');

      expect(auth.linkWithPopup).toHaveBeenCalled();
      expect(auth.signInWithPopup).not.toHaveBeenCalled();
    });
  });

  describe('a Play-only account adopted by a Google account that played elsewhere (#3187)', () => {
    /** The documents of a collection, by path. */
    const docsOf = (collection: string) =>
      [...firebase.docs].filter(([path]) => path.startsWith(`${collection}/`));

    beforeEach(() => {
      auth.become(playGamesUser('a', 'PlayAda'));
      auth.linkWithPopup.mockRejectedValue({
        code: 'auth/credential-already-in-use',
        credential: 'b',
      });
    });

    /** A player document that lands its adoption as `stored` says. */
    const document = (stored: Promise<boolean>) =>
      account.players.subscribe(({ adoption }) => adoption?.landed(stored));

    it('releases the account, then hands its link over once every document landed', async () => {
      document(Promise.resolve(true));
      document(Promise.resolve(true));

      expect(await account.signIn()).toBe('signed-in');
      await settle();

      const [[, release]] = docsOf('playGamesReleases');
      const nonce = release['nonce'];
      expect(nonce).toMatch(/^[0-9a-f]{32}$/);
      expect(release['uid']).toBe('a');
      expect(switches.at(-1)).toMatchObject({
        playerId: 'b',
        adoptsGuest: true,
        adoption: { id: nonce },
      });
      expect(docsOf('playGamesAdoptions').map(([, data]) => data)).toEqual([
        expect.objectContaining({ uid: 'b', from: 'a', nonce }),
      ]);
    });

    it('hands nothing over while a document did not land', async () => {
      document(Promise.resolve(true));
      document(Promise.resolve(false));

      await account.signIn();
      await settle();

      expect(docsOf('playGamesReleases')).toHaveLength(1);
      expect(docsOf('playGamesAdoptions')).toEqual([]);
    });

    it('switches without an adoption when the release is refused', async () => {
      firebase.refused.add('playGamesReleases/a');

      expect(await account.signIn()).toBe('signed-in');
      await settle();

      expect(switches.at(-1)).toEqual({ playerId: 'b', adoptsGuest: true });
      expect(docsOf('playGamesAdoptions')).toEqual([]);
    });

    it('releases nothing for a guest', async () => {
      auth.become(guestUser('guest-2'));
      await settle();

      await account.signIn();
      await settle();

      expect(switches.at(-1)).toEqual({ playerId: 'b', adoptsGuest: true });
      expect(docsOf('playGamesReleases')).toEqual([]);
    });
  });

  it('starts a new guest, adopting nothing, after signing out', async () => {
    auth.linkWithPopup.mockRejectedValue({
      code: 'auth/credential-already-in-use',
      credential: 'ada',
    });
    await account.signIn();

    await account.signOut();
    await settle();

    expect(switches.at(-1)).toEqual({
      playerId: 'guest-2',
      adoptsGuest: false,
    });
    expect(account.profile()).toEqual({ guest: true, name: null });
  });

  it('has nobody play between a sign-out and the next guest', async () => {
    jest.useFakeTimers();
    auth.refusesGuests = 'auth/network-request-failed';
    const ids: (string | null)[] = [];
    account.playerIds.subscribe((id) => ids.push(id));

    await account.signOut();
    await jest.advanceTimersByTimeAsync(0);

    expect(switches.at(-1)).toEqual({ playerId: null, adoptsGuest: false });
    expect(account.profile()).toBeNull();
    auth.refusesGuests = null;
    await jest.advanceTimersByTimeAsync(1000);
    expect(ids).toEqual(['guest-1', null, 'guest-2']);
    jest.useRealTimers();
  });

  it('stops asking for a guest the project refuses', async () => {
    jest.useFakeTimers();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    auth.refusesGuests = 'auth/operation-not-allowed';
    const tries = jest.spyOn(auth.sdk, 'signInAnonymously');

    await account.signOut();
    await jest.advanceTimersByTimeAsync(120_000);

    expect(tries).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  describe('deleting the account', () => {
    /** The deletion commands written so far. */
    const deletions = () =>
      firebase.writes.filter(({ path }) =>
        path.startsWith('accountDeletions/')
      );

    /** The functions answer the one deletion written so far. */
    async function answer(result: Record<string, unknown>): Promise<void> {
      await settle();
      const [{ path }] = deletions();
      firebase.put(path, { ...firebase.docs.get(path), result });
    }

    it('re-authenticates a Google player, has the account deleted and plays on as a new guest', async () => {
      auth.become(googleUser('ada', 'Ada'));
      await settle();

      const deleted = account.deleteAccount();
      await answer({ ok: true });

      expect(await deleted).toBe('deleted');
      await settle();
      expect(auth.reauthenticateWithPopup).toHaveBeenCalledTimes(1);
      // The request goes out with the token of the new sign-in.
      expect(auth.getIdToken.mock.invocationCallOrder[0]).toBeGreaterThan(
        auth.reauthenticateWithPopup.mock.invocationCallOrder[0]
      );
      expect(deletions()[0].data).toMatchObject({ uid: 'ada' });
      expect(Object.keys(deletions()[0].data ?? {}).sort()).toEqual([
        'createdAt',
        'expireAt',
        'requestedAt',
        'uid',
      ]);
      expect(switches.at(-1)).toEqual({
        playerId: 'guest-2',
        adoptsGuest: false,
      });
      expect(account.profile()).toEqual({ guest: true, name: null });
    });

    it('deletes nothing when the player closes the popup', async () => {
      auth.become(googleUser('ada', 'Ada'));
      await settle();
      auth.reauthenticateWithPopup.mockRejectedValue({
        code: 'auth/popup-closed-by-user',
      });

      expect(await account.deleteAccount()).toBe('cancelled');

      expect(deletions()).toEqual([]);
      expect(auth.currentUser?.uid).toBe('ada');
    });

    it('asks for a guest’s deletion without a popup', async () => {
      const deleted = account.deleteAccount();
      await answer({ ok: true });

      expect(await deleted).toBe('deleted');
      await settle();
      expect(auth.reauthenticateWithPopup).not.toHaveBeenCalled();
      expect(deletions()[0].data).toMatchObject({ uid: 'guest-1' });
      expect(switches.at(-1)?.playerId).toBe('guest-2');
    });

    it('asks for a Play Games player’s deletion without a popup', async () => {
      await account.signInWithToken(playGamesToken('guest-1'), 'guest-1');

      const deleted = account.deleteAccount();
      await answer({ ok: true });

      expect(await deleted).toBe('deleted');
      expect(auth.reauthenticateWithPopup).not.toHaveBeenCalled();
    });

    it('deletes nobody but the player the game was last told of', async () => {
      // Auth has switched the user, its listener has not run yet.
      auth.currentUser = googleUser('bea', 'Bea');

      expect(await account.deleteAccount()).toBe('cancelled');
      expect(auth.reauthenticateWithPopup).not.toHaveBeenCalled();
      expect(deletions()).toEqual([]);
    });

    it('deletes nobody while nobody plays', async () => {
      auth.currentUser = null;

      expect(await account.deleteAccount()).toBe('cancelled');
      expect(deletions()).toEqual([]);
    });

    it('deletes nothing when the player switched while the popup was open', async () => {
      auth.become(googleUser('ada', 'Ada'));
      await settle();
      auth.reauthenticateWithPopup.mockImplementation(async (user) => {
        auth.currentUser = googleUser('bea', 'Bea');
        return { user };
      });

      expect(await account.deleteAccount()).toBe('cancelled');
      expect(deletions()).toEqual([]);
    });

    it('keeps the player another tab switched to while the deletion ran', async () => {
      const deleted = account.deleteAccount();
      auth.become(guestUser('guest-9'));
      await answer({ ok: true });

      expect(await deleted).toBe('deleted');
      expect(auth.currentUser?.uid).toBe('guest-9');
    });

    it('tells another Google account picked in the popup', async () => {
      auth.become(googleUser('ada', 'Ada'));
      await settle();
      auth.reauthenticateWithPopup.mockRejectedValue({
        code: 'auth/user-mismatch',
      });

      expect(await account.deleteAccount()).toBe('wrong-account');
      expect(deletions()).toEqual([]);
    });

    it('asks a Google player to sign in again when the rules refuse the deletion', async () => {
      auth.become(googleUser('ada', 'Ada'));
      await settle();
      jest
        .spyOn(firebase.dbSdk, 'setDoc')
        .mockRejectedValueOnce({ code: 'permission-denied' });

      expect(await account.deleteAccount()).toBe('sign-in-again');
      expect(auth.currentUser?.uid).toBe('ada');
    });

    it('fails for a guest the rules refuse: no sign-in would mend it', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      jest
        .spyOn(firebase.dbSdk, 'setDoc')
        .mockRejectedValueOnce({ code: 'permission-denied' });

      expect(await account.deleteAccount()).toBe('failed');
      expect(auth.currentUser?.uid).toBe('guest-1');
    });

    it('fails and keeps the player when the functions answer an error', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);

      const deleted = account.deleteAccount();
      await answer({ ok: false, error: 'internal' });

      expect(await deleted).toBe('failed');
      expect(auth.currentUser?.uid).toBe('guest-1');
    });

    it('tells an offline player nothing was deleted and keeps them signed in', async () => {
      jest.useFakeTimers();
      jest
        .spyOn(firebase.dbSdk, 'setDoc')
        .mockImplementationOnce(() => new Promise<void>(() => undefined));

      const deleted = account.deleteAccount();
      await jest.advanceTimersByTimeAsync(ACCOUNT_DELETION_WRITE_MS);

      // A later delivery is past the rules' window and refused.
      expect(await deleted).toBe('offline');
      expect(auth.currentUser?.uid).toBe('guest-1');
      jest.useRealTimers();
    });

    it('stamps the request in the server’s time, whatever the device’s clock says', async () => {
      // The device's clock runs three minutes fast.
      auth.tokens.set('guest-1', {
        ...fakeToken({}),
        issuedAtTime: new Date(Date.now() - 3 * 60_000).toUTCString(),
      });

      const deleted = account.deleteAccount();
      await answer({ ok: true });

      expect(await deleted).toBe('deleted');
      expect(auth.getIdTokenResult).toHaveBeenCalledWith(
        expect.objectContaining({ uid: 'guest-1' }),
        true
      );
      const requestedAt = deletions()[0].data?.['requestedAt'] as number;
      expect(Math.abs(Date.now() - 3 * 60_000 - requestedAt)).toBeLessThan(
        5_000
      );
    });

    it('tells an offline player nothing was deleted when the server time cannot be fetched', async () => {
      auth.getIdTokenResult.mockRejectedValueOnce({
        code: 'auth/network-request-failed',
      });

      expect(await account.deleteAccount()).toBe('offline');
      expect(deletions()).toEqual([]);
      expect(auth.currentUser?.uid).toBe('guest-1');
    });

    it('signs out when the answer cannot be read: the deletion may have run', async () => {
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      jest
        .spyOn(firebase.dbSdk, 'onSnapshot')
        .mockImplementationOnce((_ref: unknown, ...args: unknown[]) => {
          const onError = args[1] as (error: unknown) => void;
          onError({ code: 'unavailable' });
          return () => undefined;
        });

      expect(await account.deleteAccount()).toBe('pending');
      await settle();
      expect(switches.at(-1)?.playerId).toBe('guest-2');
    });

    it('signs out when no answer comes in time: the deletion may have run', async () => {
      jest.useFakeTimers();

      const deleted = account.deleteAccount();
      await jest.advanceTimersByTimeAsync(ACCOUNT_DELETION_ANSWER_MS);

      expect(await deleted).toBe('pending');
      await settle();
      expect(deletions()[0].data).toMatchObject({ uid: 'guest-1' });
      expect(switches.at(-1)?.playerId).toBe('guest-2');
      jest.useRealTimers();
    });

    it('still tells a done deletion and ends the session when signing out fails afterwards (#3431)', async () => {
      const logged = jest
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      // Firebase 13.5 rejects signOut() while IndexedDB stays blocked.
      auth.signOut.mockRejectedValueOnce({ code: 'auth/internal-error' });

      const deleted = account.deleteAccount();
      await answer({ ok: true });

      expect(await deleted).toBe('deleted');
      expect(logged).toHaveBeenCalledWith(
        'Could not sign out after the account deletion',
        { code: 'auth/internal-error' }
      );
      // Auth still holds the deleted user, but nobody plays as it: nothing
      // is stored for it, and no guest comes until Auth signs out after all.
      expect(auth.currentUser?.uid).toBe('guest-1');
      expect(switches.at(-1)?.playerId).toBeNull();
      expect(account.profile()).toBeNull();
    });

    it('fails on any other error of the popup', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      auth.become(googleUser('ada', 'Ada'));
      await settle();
      auth.reauthenticateWithPopup.mockRejectedValueOnce({
        code: 'auth/network-request-failed',
      });

      expect(await account.deleteAccount()).toBe('failed');
    });
  });

  it('tells a closed popup from a failed sign-in', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    auth.linkWithPopup.mockRejectedValueOnce({
      code: 'auth/popup-closed-by-user',
    });
    auth.linkWithPopup.mockRejectedValueOnce({ code: 'auth/network-error' });

    expect(await account.signIn()).toBe('cancelled');
    expect(await account.signIn()).toBe('failed');
    expect(switches).toHaveLength(1);
  });

  describe('owner', () => {
    it('is nobody as a guest, without reading the token', () => {
      expect(account.owner()).toBe(false);
      expect(auth.getIdTokenResult).not.toHaveBeenCalled();
    });

    it('is the Google account with the admin claim and a verified email, read from the token it holds', async () => {
      auth.tokens.set('ada', OWNER_TOKEN);

      auth.become(googleUser('ada', 'Ada'));
      await settle();

      expect(account.owner()).toBe(true);
      // No forced refresh: the admin area checks with a fresh one.
      const [user, forceRefresh] = auth.getIdTokenResult.mock.lastCall ?? [];
      expect(user).toMatchObject({ uid: 'ada' });
      expect(forceRefresh).toBeUndefined();
    });

    it.each<[string, FakeToken]>([
      ['no admin claim', { ...OWNER_TOKEN, claims: { email_verified: true } }],
      [
        'an admin claim that is not true',
        { ...OWNER_TOKEN, claims: { admin: 'yes', email_verified: true } },
      ],
      [
        'an unverified email',
        { ...OWNER_TOKEN, claims: { admin: true, email_verified: false } },
      ],
      [
        'a sign-in other than Google',
        { ...OWNER_TOKEN, signInProvider: 'password' },
      ],
    ])('is nobody with %s', async (_case, token) => {
      auth.tokens.set('ada', token);

      auth.become(googleUser('ada', 'Ada'));
      await settle();

      expect(account.owner()).toBe(false);
    });

    it('follows the token: a claim granted shows with the next one, and goes with a sign-out', async () => {
      auth.become(googleUser('ada', 'Ada'));
      await settle();
      expect(account.owner()).toBe(false);

      auth.tokens.set('ada', OWNER_TOKEN);
      auth.newToken();
      await settle();
      expect(account.owner()).toBe(true);

      await account.signOut();
      await settle();
      expect(account.owner()).toBe(false);
    });

    it('is nobody when the token cannot be read', async () => {
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      auth.getIdTokenResult.mockRejectedValueOnce(new Error('offline'));

      auth.become(googleUser('ada', 'Ada'));
      await settle();

      expect(account.owner()).toBe(false);
    });
  });
});
