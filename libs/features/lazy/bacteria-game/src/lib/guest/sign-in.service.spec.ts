import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  provideRecordingAnalytics,
  RecordingAnalytics,
} from '@wolsok/shared-analytics/testing';
import { ProgressService } from '../progress.service';
import {
  DeleteOutcome,
  GameAccount,
  PlayerProfile,
  SignInOutcome,
} from '../storage/game-account';
import { SignIn } from './sign-in.service';

describe('SignIn', () => {
  let analytics: RecordingAnalytics;
  let outcome: SignInOutcome;
  let profile: ReturnType<typeof signal<PlayerProfile | null>>;
  let tokenAccepted: boolean;
  let deletion: () => Promise<DeleteOutcome>;

  beforeEach(() => {
    analytics = new RecordingAnalytics();
    outcome = 'signed-in';
    profile = signal<PlayerProfile | null>({ guest: true, name: null });
    tokenAccepted = true;
    deletion = () => Promise.resolve('deleted');
    TestBed.configureTestingModule({
      providers: [
        provideRecordingAnalytics(analytics),
        {
          provide: GameAccount,
          useValue: {
            profile,
            signIn: () => Promise.resolve(outcome),
            signInWithToken: () => Promise.resolve(tokenAccepted),
            signOut: () => Promise.resolve(),
            deleteAccount: () => deletion(),
          },
        },
        { provide: ProgressService, useValue: { loaded: signal(true) } },
      ],
    });
  });

  it('counts a sign-in with Google', async () => {
    const signIn = TestBed.inject(SignIn);
    await signIn.signIn();

    expect(signIn.signIns()).toBe(1);
    expect(analytics.events).toEqual([
      { name: 'login', params: { method: 'google' } },
    ]);
  });

  it.each(['cancelled', 'failed'] as const)(
    'counts a sign-in that was %s',
    async (how) => {
      outcome = how;
      const signIn = TestBed.inject(SignIn);

      await signIn.signIn();

      expect(signIn.failed()).toBe(how === 'failed');
      expect(signIn.signIns()).toBe(0);
      expect(analytics.events).toEqual([
        { name: 'login_failed', params: { reason: how } },
      ]);
    }
  );

  it('keeps counting successful sign-ins across a cancellation and sign-out', async () => {
    const signIn = TestBed.inject(SignIn);
    await signIn.signIn();
    await signIn.signOut();
    expect(signIn.signIns()).toBe(1);

    outcome = 'cancelled';
    await signIn.signIn();
    expect(signIn.signIns()).toBe(1);

    outcome = 'signed-in';
    await signIn.signIn();
    expect(signIn.signIns()).toBe(2);
  });

  describe('with a Play Games token', () => {
    it('counts a guest that became a signed-in player', async () => {
      const signIn = TestBed.inject(SignIn);
      await signIn.signInWithToken({ value: 'token', uid: 'guest' }, 'guest');

      expect(signIn.signIns()).toBe(1);
      expect(analytics.events).toEqual([
        { name: 'login', params: { method: 'play_games' } },
      ]);
    });

    it('counts no renewed session of a signed-in player', async () => {
      profile.set({ guest: false, name: 'Ada' });
      const signIn = TestBed.inject(SignIn);
      await signIn.signInWithToken({ value: 'token', uid: 'guest' }, 'guest');

      expect(signIn.signIns()).toBe(0);
      expect(analytics.events).toEqual([]);
    });

    it('shows no failure for a refused token', async () => {
      tokenAccepted = false;
      const signIn = TestBed.inject(SignIn);
      await signIn.signInWithToken({ value: 'token', uid: 'guest' }, 'guest');

      expect(signIn.failed()).toBe(false);
      expect(signIn.signIns()).toBe(0);
    });
  });

  it('counts a sign-out', async () => {
    await TestBed.inject(SignIn).signOut();

    expect(analytics.events).toEqual([{ name: 'logout', params: undefined }]);
  });

  describe('deleting the account', () => {
    it.each(['deleted', 'cancelled', 'sign-in-again', 'failed'] as const)(
      'keeps how it ended: %s',
      async (how) => {
        deletion = () => Promise.resolve(how);
        const signIn = TestBed.inject(SignIn);

        await signIn.deleteAccount();

        expect(signIn.deletion()).toBe(how);
        expect(signIn.busy()).toBe(false);
        expect(analytics.events).toEqual([]);
      }
    );

    it('counts a throw as failed', async () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined);
      deletion = () => Promise.reject(new Error('gone'));
      const signIn = TestBed.inject(SignIn);

      await signIn.deleteAccount();

      expect(signIn.deletion()).toBe('failed');
    });

    it('is busy while it runs, and starts nothing else meanwhile', async () => {
      let finish: (outcome: DeleteOutcome) => void = () => undefined;
      deletion = () => new Promise((resolve) => (finish = resolve));
      const signIn = TestBed.inject(SignIn);

      const running = signIn.deleteAccount();
      expect(signIn.busy()).toBe(true);
      expect(signIn.deletion()).toBeNull();
      await signIn.signIn();
      finish('deleted');
      await running;

      expect(signIn.signIns()).toBe(0);
      expect(signIn.deletion()).toBe('deleted');
    });
  });
});
