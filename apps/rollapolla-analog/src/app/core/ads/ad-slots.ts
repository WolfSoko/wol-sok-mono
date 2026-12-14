import {
  EnvironmentProviders,
  InjectionToken,
  makeEnvironmentProviders,
  Signal,
  signal,
} from '@angular/core';

/**
 * What the ad slots of the pages report to: where the slots show at all,
 * and which placeholders are in the page.
 */
export interface AdSlots {
  /** Whether the slots render: their wrapper reserves the ad's space. */
  readonly enabled: boolean;
  /**
   * Counts the page views: each new one requests the ads again, so a slot
   * that was left empty reserves its space again.
   */
  readonly pageViews: Signal<number>;
  /** A slot's placeholder entered the page. */
  register(placeholderId: number): void;
  /** A slot's placeholder left the page. */
  unregister(placeholderId: number): void;
}

const NO_AD_SLOTS: AdSlots = {
  enabled: false,
  pageViews: signal(0).asReadonly(),
  register: () => undefined,
  unregister: () => undefined,
};

/**
 * Slots that reserve their space but request nothing: the server renders
 * them so the page does not shift once the browser shows the ads, and the
 * browser's `provideEzoicAds()` takes over from them.
 */
const RESERVED_AD_SLOTS: AdSlots = { ...NO_AD_SLOTS, enabled: true };

/** Without `provideAdSlots()` (development, e2e) no slot shows. */
export const AD_SLOTS = new InjectionToken<AdSlots>('AD_SLOTS', {
  providedIn: 'root',
  factory: () => NO_AD_SLOTS,
});

/** Ads on this build (production): the slots render on server and browser. */
export function provideAdSlots(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: AD_SLOTS, useValue: RESERVED_AD_SLOTS },
  ]);
}
