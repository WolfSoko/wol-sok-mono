import { computed, inject, Provider } from '@angular/core';
import { Account, ACCOUNT } from '@wolsok/feat-api-account';
import { AuthenticationService } from './authentication.service';
import { AuthFacade } from './fire-auth';

/** Provides `ACCOUNT` from the Firebase sign-in with Google. */
export function provideFirebaseAccount(): Provider {
  return { provide: ACCOUNT, useFactory: firebaseAccount };
}

function firebaseAccount(): Account {
  const profile = inject(AuthFacade).profile;
  const authentication = inject(AuthenticationService);
  return {
    uid: computed(() => profile()?.uid ?? null),
    signIn: async () => {
      await authentication.signIn();
    },
  };
}
