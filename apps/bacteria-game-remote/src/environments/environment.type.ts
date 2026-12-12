import type {
  GameCloudOptions,
  GameSupportOptions,
} from '@wolsok/feat-lazy-bac-game';
import type { ErrorReportOptions } from '@wolsok/shared-error-reports';

export interface Environment {
  production: boolean;
  /**
   * The Firebase project that keeps the players' progress, null to keep it
   * in the browser's local storage.
   */
  gameCloud: GameCloudOptions | null;
  /** Tips and ads on the game's own site. */
  support: GameSupportOptions;
  /**
   * Error reports to Sentry, only from the live site: without it the game
   * starts no Sentry. `startErrorReports` adds the release, so the version
   * stays out of this file, which the lazy routes import (#3342, #3380).
   */
  sentry?: ErrorReportOptions;
}
