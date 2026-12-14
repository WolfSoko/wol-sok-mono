import {
  EnvironmentProviders,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
} from '@angular/core';
import {
  deviceStorage,
  KeyValueStorage,
  writeStored,
} from '@wolsok/utils-browser-storage';

/**
 * Where RollaPolla's own consent banner kept the visitor's answers, before
 * Ezoic's Gatekeeper became the only one (#3467).
 */
export const FORMER_CONSENT_KEYS = [
  'rap-analytics-consent',
  'rap-ads-consent',
] as const;

/** Removes those answers, so no stale choice stays on the device. */
export function forgetFormerConsent(
  storage: KeyValueStorage | undefined = deviceStorage()
): void {
  for (const key of FORMER_CONSENT_KEYS) {
    writeStored(key, null, storage);
  }
}

/** Forgets the former answers on each start in the browser. */
export function provideFormerConsentCleanup(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideEnvironmentInitializer(() => forgetFormerConsent()),
  ]);
}
