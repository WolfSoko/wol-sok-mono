import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ReportingErrorHandler } from '@wolsok/shared-error-reports';
import { reloadOnStaleBundle } from '@wolsok/utils-stale-bundle';
import { provideShellErrorHandler } from './stale-bundle-error-handler';

jest.mock('@wolsok/utils-stale-bundle', () => ({
  ...jest.requireActual('@wolsok/utils-stale-bundle'),
  reloadOnStaleBundle: jest.fn(),
}));

describe('the shell error handler', () => {
  let handler: ErrorHandler;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ providers: [provideShellErrorHandler()] });
    handler = TestBed.inject(ErrorHandler);
  });

  afterEach(() => jest.restoreAllMocks());

  it('should keep reporting errors (where main.ts started the reports)', () => {
    expect(handler).toBeInstanceOf(ReportingErrorHandler);
  });

  it('should hand a @defer chunk a release removed to the guarded reload', () => {
    // given
    const error = new Error('NG0750: Defer block failed to load');

    // when
    handler.handleError(error);

    // then
    expect(reloadOnStaleBundle).toHaveBeenCalledTimes(1);
    expect(reloadOnStaleBundle).toHaveBeenCalledWith({ error });
  });

  it('should reload for the bare NG0750 a production build throws', () => {
    // given
    const error = new Error('NG0750');

    // when
    handler.handleError(error);

    // then
    expect(reloadOnStaleBundle).toHaveBeenCalledWith({ error });
  });

  it('should reload for a rejected dynamic import', () => {
    handler.handleError(
      new TypeError('Failed to fetch dynamically imported module: /chunk.js')
    );

    expect(reloadOnStaleBundle).toHaveBeenCalledTimes(1);
  });

  it('should log any other error without reloading', () => {
    // when
    handler.handleError(new Error('in a component'));

    // then
    expect(reloadOnStaleBundle).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });
});
