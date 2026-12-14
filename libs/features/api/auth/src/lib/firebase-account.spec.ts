import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ACCOUNT } from '@wolsok/feat-api-account';
import { AuthenticationService } from './authentication.service';
import { provideFirebaseAccount } from './firebase-account';
import { AuthFacade } from './fire-auth';
import { Profile } from './profile';

describe('provideFirebaseAccount', () => {
  function setup() {
    const profile = signal<Profile | null | undefined>(undefined);
    const signIn = jest.fn().mockResolvedValue(null);
    TestBed.configureTestingModule({
      providers: [
        provideFirebaseAccount(),
        { provide: AuthFacade, useValue: { profile } },
        { provide: AuthenticationService, useValue: { signIn } },
      ],
    });
    return { account: TestBed.inject(ACCOUNT), profile, signIn };
  }

  it('has no uid before the sign-in state is known', () => {
    const { account } = setup();

    expect(account.uid()).toBeNull();
  });

  it('follows the signed-in profile', () => {
    const { account, profile } = setup();

    profile.set({ uid: 'u1', displayName: null, photoURL: null, email: null });
    expect(account.uid()).toBe('u1');

    profile.set(null);
    expect(account.uid()).toBeNull();
  });

  it('signs in through the authentication service', async () => {
    const { account, signIn } = setup();

    await account.signIn();

    expect(signIn).toHaveBeenCalledTimes(1);
  });
});
