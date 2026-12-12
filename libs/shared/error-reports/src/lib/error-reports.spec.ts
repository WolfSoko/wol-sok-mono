import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import * as Sentry from '@sentry/angular';
import { WORKSPACE_VERSION } from '@wolsok/utils-version';
import {
  type ErrorReportOptions,
  provideErrorReports,
  startErrorReports,
} from './error-reports';
import { scrubBreadcrumb, scrubEvent } from './scrub';

jest.mock('@sentry/angular', () => ({
  init: jest.fn(),
  captureException: jest.fn(),
}));

/** The filter form of `integrations`, as `sentryOptions` passes it. */
type IntegrationsFilter = Extract<
  NonNullable<Sentry.BrowserOptions['integrations']>,
  (...args: never[]) => unknown
>;
type Integration = Parameters<IntegrationsFilter>[0][number];

/** The module afresh: each test starts without a started SDK. */
function errorReports(): typeof import('./error-reports') {
  let module: typeof import('./error-reports') | undefined;
  jest.isolateModules(() => {
    module = jest.requireActual('./error-reports');
  });
  if (!module) {
    throw new Error('error-reports did not load');
  }
  return module;
}

/** Lets the SDK's import and the reports queued on it settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const OPTIONS: ErrorReportOptions = {
  dsn: 'https://key@o1.ingest.us.sentry.io/2',
  environment: 'production',
};

/** The release project the apps pass, as `releaseName` takes it. */
const PROJECT = 'bacteria-wars';

describe('error reports', () => {
  beforeEach(() => jest.clearAllMocks());

  it('start no Sentry without options, and report nothing', async () => {
    const { reportError, startErrorReports } = errorReports();
    startErrorReports(PROJECT, undefined);
    reportError(new Error('lost'));
    await settle();
    expect(Sentry.init).not.toHaveBeenCalled();
    expect(Sentry.captureException).not.toHaveBeenCalled();
  });

  it('start Sentry with the options, errors only and no personal data', async () => {
    errorReports().startErrorReports(PROJECT, OPTIONS);
    await settle();
    expect(Sentry.init).toHaveBeenCalledTimes(1);
    const options = jest.mocked(Sentry.init).mock.calls[0][0];
    expect(options).toMatchObject({
      dsn: OPTIONS.dsn,
      environment: 'production',
      release: `bacteria-wars@v${WORKSPACE_VERSION}`,
      dataCollection: {
        userInfo: false,
        cookies: false,
        urlQueryParams: false,
      },
    });
    // The isolated module has a scrubber of its own: the same functions.
    expect(options?.beforeSend?.name).toBe(scrubEvent.name);
    expect(options?.beforeBreadcrumb?.name).toBe(scrubBreadcrumb.name);
    expect(options).not.toHaveProperty('tracesSampleRate');
    expect(options).not.toHaveProperty('replaysSessionSampleRate');
  });

  it('leave out console breadcrumbs and sessions', () => {
    const named = (name: string) => ({ name }) as Integration;
    const integrations = errorReports().sentryOptions(OPTIONS, 'app@v1.2.3')
      .integrations as IntegrationsFilter;
    expect(
      integrations(
        ['GlobalHandlers', 'Console', 'Breadcrumbs', 'BrowserSession'].map(
          named
        )
      ).map(({ name }) => name)
    ).toEqual(['GlobalHandlers', 'Breadcrumbs']);
  });

  it('report an error from before the SDK loaded once it started', async () => {
    const { reportError, startErrorReports } = errorReports();
    startErrorReports(PROJECT, OPTIONS);
    const error = new Error('early');
    reportError(error);
    expect(Sentry.captureException).not.toHaveBeenCalled();

    await settle();
    expect(Sentry.captureException).toHaveBeenCalledWith(error);
    expect(jest.mocked(Sentry.init).mock.invocationCallOrder[0]).toBeLessThan(
      jest.mocked(Sentry.captureException).mock.invocationCallOrder[0]
    );
  });

  it("keep Angular's error handler without options", () => {
    TestBed.configureTestingModule({
      providers: [provideErrorReports(undefined)],
    });
    expect(TestBed.inject(ErrorHandler).constructor.name).not.toBe(
      'ReportingErrorHandler'
    );
  });

  it("log Angular's errors and hand them to Sentry with options", async () => {
    // The one test that starts this file's own module: its handler is
    // Angular's, which the isolated modules' copies are not.
    startErrorReports(PROJECT, OPTIONS);
    TestBed.configureTestingModule({
      providers: [provideErrorReports(OPTIONS)],
    });
    const logged = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    const error = new Error('in a component');

    TestBed.inject(ErrorHandler).handleError(error);
    await settle();

    expect(logged).toHaveBeenCalled();
    expect(Sentry.captureException).toHaveBeenCalledWith(error);
    logged.mockRestore();
  });
});
