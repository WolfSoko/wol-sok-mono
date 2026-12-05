import type { ErrorReportOptions } from '@wolsok/shared-error-reports';
import { releaseName } from '@wolsok/utils-version';
import type { Environment } from './environments/environment.type';

/**
 * The error reports' options with the release the release workflow
 * creates (the tag `v<version.json>` it builds from). Only the start
 * (`bootstrap.ts`, `app.config.ts`) imports it, never the environment: the
 * version changes with every release, and every chunk that imports it, or
 * imports a chunk that does, gets a new name the service worker downloads
 * again (#3342).
 */
export function errorReports(
  sentry: Environment['sentry']
): ErrorReportOptions | undefined {
  return sentry && { ...sentry, release: releaseName('bacteria-wars') };
}
