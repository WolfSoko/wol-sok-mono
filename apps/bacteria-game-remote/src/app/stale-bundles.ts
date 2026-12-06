import {
  EnvironmentProviders,
  ErrorHandler,
  inject,
  Injectable,
  Injector,
  makeEnvironmentProviders,
} from '@angular/core';
import {
  NavigationError,
  RouterFeatures,
  withNavigationErrorHandler,
} from '@angular/router';
import { ReportingErrorHandler } from '@wolsok/shared-error-reports';
import {
  FailedLoad,
  isStaleBundleError,
  reloadOnStaleBundle,
} from '@wolsok/utils-stale-bundle';
import { first } from 'rxjs';
import { playerFree, RELOAD_PAGE, START_UPDATE_WAIT_MS } from './pwa-updates';

/**
 * How long after a reload another stale chunk stays an error: longer than
 * the start, whose look for a new release alone may take
 * {@link START_UPDATE_WAIT_MS}, so a chunk that is really missing does not
 * reload the page again and again.
 */
export const STALE_RELOAD_GUARD_MS = 6 * START_UPDATE_WAIT_MS;

/**
 * Brings a page of an older release onto the new one when a chunk it
 * loads late is gone (#3405): every release replaces the hashed files, so
 * a page still on the last one gets 404 for a lazy route or a `@defer`
 * block it had not loaded yet. It reloads once the player is out of any
 * match or replay; `reloadOnStaleBundle` keeps it to one reload in its
 * guard time, so a chunk that is really missing stays an error.
 */
@Injectable({ providedIn: 'root' })
export class StaleBundleRecovery {
  private readonly free = playerFree();
  private readonly reloadPage = inject(RELOAD_PAGE);
  /** The load a reload waits for the player to be free for, if any. */
  private waiting: FailedLoad | undefined;

  /**
   * Reloads at the load's URL, if a release removed what it loaded. Loads
   * that fail while one waits wait with it: the last one with a URL wins.
   */
  public recover(failed: FailedLoad): void {
    if (!isStaleBundleError(failed.error)) {
      return;
    }
    const waiting = this.waiting;
    // A failed link reaches the router's handler with its URL, then this
    // handler without one: the URL stays.
    if (waiting === undefined || failed.url !== undefined) {
      this.waiting = failed;
    }
    if (waiting !== undefined) {
      return;
    }
    this.free.pipe(first(Boolean)).subscribe(() => {
      const load = this.waiting as FailedLoad;
      this.waiting = undefined;
      reloadOnStaleBundle(load, {
        reload: this.reloadPage,
        guardMs: STALE_RELOAD_GUARD_MS,
      });
    });
  }
}

/**
 * Angular's handler with its report (where `main.ts` started the reports),
 * and the recovery from a `@defer` block whose chunk is gone, whose error
 * reaches only this handler.
 */
@Injectable()
class GameErrorHandler extends ReportingErrorHandler {
  private readonly injector = inject(Injector);

  public override handleError(error: unknown): void {
    super.handleError(error);
    // The recovery is made on the first stale chunk only: the handler is
    // made before the app starts, and any other error must not build it.
    if (isStaleBundleError(error)) {
      // No URL: the page reloads where it is.
      this.injector.get(StaleBundleRecovery).recover({ error });
    }
  }
}

/**
 * The game's error handler: reports Angular's errors (where `main.ts`
 * started the reports) and recovers from a `@defer` chunk a release
 * removed.
 */
export function provideGameErrorHandler(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: ErrorHandler, useClass: GameErrorHandler },
  ]);
}

/** Recovers from a lazy route whose chunk a release removed. */
export function withStaleBundleRecovery(): RouterFeatures {
  return withNavigationErrorHandler((error: NavigationError) =>
    inject(StaleBundleRecovery).recover(error)
  );
}
