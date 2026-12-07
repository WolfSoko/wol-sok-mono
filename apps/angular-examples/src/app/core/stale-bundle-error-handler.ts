import { EnvironmentProviders, ErrorHandler, Injectable } from '@angular/core';
import { makeEnvironmentProviders } from '@angular/core';
import { ReportingErrorHandler } from '@wolsok/shared-error-reports';
import {
  isStaleBundleError,
  reloadOnStaleBundle,
} from '@wolsok/utils-stale-bundle';

/**
 * Angular's handler with its report (where `main.ts` started the reports),
 * and the recovery from a `@defer` block whose chunk a release removed
 * (#3407): that block fails with `NG0750` through this handler only, and
 * stays blank until the visitor reloads. The page reloads where it is,
 * once within the lib's guard time; any other error is handled as before.
 */
@Injectable()
export class StaleBundleErrorHandler extends ReportingErrorHandler {
  public override handleError(error: unknown): void {
    super.handleError(error);
    if (isStaleBundleError(error)) {
      reloadOnStaleBundle({ error });
    }
  }
}

/** The shell's error handler: reports errors and recovers from stale chunks. */
export function provideShellErrorHandler(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: ErrorHandler, useClass: StaleBundleErrorHandler },
  ]);
}
