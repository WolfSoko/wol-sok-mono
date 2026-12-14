import { InjectionToken, Signal } from '@angular/core';

/** The signed-in account, as far as a feature saving per user needs it. */
export interface Account {
  /** The account's id while signed in, else `null`. */
  readonly uid: Signal<string | null>;
  /** Starts the sign-in; resolves once it finished or failed. */
  signIn(): Promise<void>;
}

/**
 * Provided only by an app with a sign-in: inject it with `optional: true`
 * and offer saving only where it is there.
 */
export const ACCOUNT = new InjectionToken<Account>('ACCOUNT');
