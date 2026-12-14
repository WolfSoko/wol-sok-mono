import {
  DestroyRef,
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
} from '@angular/core';
import { FirebaseApp } from '@angular/fire/app';
import { provideFirebaseAnalytics, tcfConsent } from '@wolsok/shared-analytics';
import { distinctUntilChanged, map } from 'rxjs';
import { Account, isGoogleAccount } from '../../../shared/account';
import { AccountPort } from '../../ports/account.port';
import { injectRollaPollaAnalytics } from './rollapolla-analytics';

/** Google in the IAB Global Vendor List. */
export const GOOGLE_TCF_VENDOR = 755;

/**
 * The TCF purposes the statistics need: store and/or access information on
 * a device (1), measure content performance (8).
 */
export const ANALYTICS_TCF_PURPOSES = [1, 8] as const;

/**
 * Firebase Analytics for the GA4 property of the Firebase app (its
 * `measurementId`), once the visitor consents in Ezoic's Gatekeeper (#3467):
 * page views and the events of `RollaPollaEvents`, with the kind of account
 * as a user property. Where Gatekeeper asks no one (outside the GDPR), the
 * statistics stay off.
 */
export function provideGoogleAnalytics(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideFirebaseAnalytics({
      consent: tcfConsent({
        vendor: GOOGLE_TCF_VENDOR,
        purposes: ANALYTICS_TCF_PURPOSES,
      }),
      app: () => inject(FirebaseApp),
    }),
    provideEnvironmentInitializer(reportAccountKind),
  ]);
}

export type AccountKind = 'none' | 'anonymous' | 'google';

export function accountKind(account: Account | null): AccountKind {
  if (account === null) return 'none';
  return isGoogleAccount(account) ? 'google' : 'anonymous';
}

function reportAccountKind(): void {
  const analytics = injectRollaPollaAnalytics();
  const subscription = inject(AccountPort)
    .account$.pipe(map(accountKind), distinctUntilChanged())
    .subscribe((account) => analytics.setUserProperties({ account }));
  inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
}
