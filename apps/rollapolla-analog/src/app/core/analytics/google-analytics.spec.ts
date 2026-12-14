import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  FirebaseApp,
  initializeApp,
  provideFirebaseApp,
} from '@angular/fire/app';
import {
  initializeAnalytics,
  setAnalyticsCollectionEnabled,
  setUserProperties,
} from 'firebase/analytics';
import { BehaviorSubject } from 'rxjs';
import { Account } from '../../../shared/account';
import { AccountPort } from '../../ports/account.port';
import {
  accountKind,
  ANALYTICS_TCF_PURPOSES,
  GOOGLE_TCF_VENDOR,
  provideGoogleAnalytics,
} from './google-analytics';

const analyticsInstance = {};

vi.mock('firebase/analytics', () => ({
  initializeAnalytics: vi.fn(() => analyticsInstance),
  isSupported: vi.fn(async () => true),
  logEvent: vi.fn(),
  setAnalyticsCollectionEnabled: vi.fn(),
  setConsent: vi.fn(),
  setDefaultEventParameters: vi.fn(),
  setUserProperties: vi.fn(),
}));

const anonymous: Account = {
  uid: 'a',
  isAnonymous: true,
  displayName: null,
  photoUrl: null,
};

type TcfListener = (tcData: object, success: boolean) => void;
type TcfWindow = typeof globalThis & { __tcfapi?: unknown };

/** What Gatekeeper reports once the visitor agreed to the statistics. */
const CONSENTED = {
  gdprApplies: true,
  eventStatus: 'useractioncomplete',
  purpose: { consents: { 1: true, 8: true } },
  vendor: { consents: { 755: true } },
};

describe('provideGoogleAnalytics', () => {
  const account$ = new BehaviorSubject<Account | null>(null);
  let tcfListeners: TcfListener[];

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    account$.next(null);
    tcfListeners = [];
    (globalThis as TcfWindow).__tcfapi = (
      _command: string,
      _version: number,
      listener: TcfListener
    ) => tcfListeners.push(listener);
  });

  afterEach(() => {
    delete (globalThis as TcfWindow).__tcfapi;
    document.cookie = '_ga=; max-age=0; path=/';
  });

  /** Renders, then lets Gatekeeper report the visitor's choice. */
  async function render(choice: object | null = CONSENTED): Promise<void> {
    TestBed.configureTestingModule({
      providers: [
        provideFirebaseApp(() => initializeApp({ appId: 'test' })),
        { provide: AccountPort, useValue: { account$ } },
        provideGoogleAnalytics(),
      ],
    });
    TestBed.inject(ApplicationRef).tick();
    await settle();
    if (choice) await report(choice);
  }

  async function report(choice: object): Promise<void> {
    tcfListeners.forEach((listener) => listener(choice, true));
    await settle();
  }

  async function settle(): Promise<void> {
    await vi.dynamicImportSettled();
    await new Promise((resolve) => setTimeout(resolve));
  }

  it("asks Gatekeeper for Google's consent to device storage and content measurement", () => {
    expect(GOOGLE_TCF_VENDOR).toBe(755);
    expect(ANALYTICS_TCF_PURPOSES).toEqual([1, 8]);
  });

  it('starts analytics on the Firebase app once the visitor consents in Gatekeeper', async () => {
    await render();

    expect(initializeAnalytics).toHaveBeenCalledExactlyOnceWith(
      TestBed.inject(FirebaseApp),
      expect.anything()
    );
  });

  it('loads nothing before Gatekeeper reports a choice', async () => {
    await render(null);

    expect(initializeAnalytics).not.toHaveBeenCalled();
  });

  it('loads nothing where Gatekeeper asks no one (outside the GDPR)', async () => {
    await render({ ...CONSENTED, gdprApplies: false });

    expect(initializeAnalytics).not.toHaveBeenCalled();
  });

  it('stops and deletes the Google Analytics cookies when the visitor withdraws in Gatekeeper', async () => {
    await render();
    document.cookie = '_ga=GA1.1.1; path=/';

    await report({ ...CONSENTED, vendor: { consents: { 755: false } } });

    expect(setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(
      expect.anything(),
      false
    );
    expect(document.cookie).not.toContain('_ga=');
  });

  it('reports the kind of account as it changes', async () => {
    await render();
    account$.next(anonymous);
    account$.next({ ...anonymous, displayName: 'Same kind' });
    account$.next({ ...anonymous, isAnonymous: false });
    await settle();

    expect(vi.mocked(setUserProperties).mock.calls.map(([, p]) => p)).toEqual([
      { account: 'none' },
      { account: 'anonymous' },
      { account: 'google' },
    ]);
  });
});

describe('accountKind', () => {
  it.each([
    [null, 'none'],
    [anonymous, 'anonymous'],
    [{ ...anonymous, isAnonymous: false }, 'google'],
  ] as const)('names %o %s', (account, kind) => {
    expect(accountKind(account)).toBe(kind);
  });
});
