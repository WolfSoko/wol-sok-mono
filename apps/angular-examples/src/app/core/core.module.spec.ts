import { ErrorHandler, NgModule } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import * as Sentry from '@sentry/angular';
import { ACCOUNT } from '@wolsok/feat-api-account';
import { provideCore } from './core.module';

jest.mock('@sentry/angular', () => ({
  init: jest.fn(),
  captureException: jest.fn(),
}));

// The Firebase-bound parts of the shell's providers, which no spec reaches.
jest.mock('@wolsok/shared-data-access', () => ({
  provideDataAccess: () => [],
}));
jest.mock('@wolsok/feat-api-auth', () => {
  @NgModule({})
  class AuthModule {
    public static forRoot() {
      return { ngModule: AuthModule, providers: [] };
    }
  }
  const { signal } = jest.requireActual('@angular/core');
  const { ACCOUNT } = jest.requireActual('@wolsok/feat-api-account');
  return {
    AuthModule,
    provideFirebaseAccount: () => ({
      provide: ACCOUNT,
      useValue: { uid: signal(null), signIn: jest.fn() },
    }),
  };
});

describe('the shell outside production', () => {
  afterEach(() => jest.restoreAllMocks());

  it('starts no Sentry and only logs errors', async () => {
    TestBed.configureTestingModule({ providers: [provideCore()] });

    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    TestBed.inject(ErrorHandler).handleError(new Error('in a component'));
    expect(log).toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(Sentry.init).not.toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });
});

describe('the shell', () => {
  it('provides the signed-in account to features that save per user', () => {
    TestBed.configureTestingModule({ providers: [provideCore()] });

    expect(TestBed.inject(ACCOUNT, null)).not.toBeNull();
  });
});
