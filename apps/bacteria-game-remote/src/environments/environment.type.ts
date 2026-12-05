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
   * starts no Sentry. Without the release, which only the start adds
   * (`release.ts`): this file reaches the exposed routes, and a version in
   * it renamed their chunks on every release (#3342).
   */
  sentry?: Omit<ErrorReportOptions, 'release'>;
}
