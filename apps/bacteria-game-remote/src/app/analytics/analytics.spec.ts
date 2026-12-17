import { TestBed } from '@angular/core/testing';
import type { GameCloudOptions } from '@wolsok/feat-lazy-bac-game';
import {
  Analytics,
  ConsentPrompt,
  type FirebaseAnalyticsOptions,
  provideFirebaseAnalytics,
} from '@wolsok/shared-analytics';
import { deleteApp } from 'firebase/app';
import { environment as e2e } from '../../environments/environment.e2e';
import { environment as prod } from '../../environments/environment.prod';
import { provideGameAnalytics } from './analytics';

// The real provider, watched for the options it is given.
jest.mock('@wolsok/shared-analytics', () => {
  const actual = jest.requireActual('@wolsok/shared-analytics');
  return {
    ...actual,
    provideFirebaseAnalytics: jest.fn(actual.provideFirebaseAnalytics),
  };
});

/** The options `provideGameAnalytics` last gave the shared provider. */
function lastAnalyticsOptions(): FirebaseAnalyticsOptions {
  const call = jest.mocked(provideFirebaseAnalytics).mock.calls.at(-1);
  if (!call) throw new Error('provideFirebaseAnalytics was not called');
  return call[0];
}

describe('provideGameAnalytics', () => {
  function provided(cloud: GameCloudOptions | null) {
    TestBed.configureTestingModule({
      providers: [provideGameAnalytics(cloud)],
    });
    return {
      consent: TestBed.inject(ConsentPrompt, null),
      analytics: TestBed.inject(Analytics, null),
    };
  }

  it('measures the live site, asking the player first', () => {
    const { consent, analytics } = provided(prod.gameCloud);

    expect(prod.gameCloud?.firebase.measurementId).toBeTruthy();
    expect(consent).not.toBeNull();
    expect(analytics).not.toBeNull();
  });

  it.each([
    ['without the cloud', null],
    ['against the emulators (e2e)', e2e.gameCloud],
  ])('measures nothing %s', (_, cloud) => {
    expect(provided(cloud)).toEqual({ consent: null, analytics: null });
  });

  // The SDK and the game's Firebase app load only once the player said yes,
  // so only the shared provider calls this, and no other spec does.
  it("measures on the game's own Firebase app, under the game's consent key", async () => {
    provided(prod.gameCloud);
    const options = lastAnalyticsOptions();

    const app = await options.app();

    expect(options.storageKey).toBe('bacteria-wars-stats-consent');
    expect(app.name).toBe('bacteria-wars');
    expect(app.options.measurementId).toBe(
      prod.gameCloud?.firebase.measurementId
    );
    await deleteApp(app);
  });
});
