import {
  DOCUMENT,
  EnvironmentProviders,
  ErrorHandler,
  inject,
  Injectable,
  InjectionToken,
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
import { playerFree, START_UPDATE_WAIT_MS } from './pwa-updates';

/**
 * How long after a reload another stale chunk stays an error: longer than
 * the start, whose look for a new release alone may take
 * {@link START_UPDATE_WAIT_MS}, so a chunk that is really missing does not
 * reload the page again and again.
 */
export const STALE_RELOAD_GUARD_MS = 6 * START_UPDATE_WAIT_MS;

/**
 * Loads a URL anew in this page, which loads the release served there. The
 * page's own URL is reloaded: assigned, a URL with a hash would only jump.
 */
export const RELOAD_AT = new InjectionToken<(url: string) => void>(
  'RELOAD_AT',
  {
    providedIn: 'root',
    factory: () => {
      const location = inject(DOCUMENT).location;
      return (url) =>
        url === location.href ? location.reload() : location.assign(url);
    },
  }
);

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
  private readonly reloadAt = inject(RELOAD_AT);

  /** Reloads at the load's URL, if a release removed what it loaded. */
  public recover(failed: FailedLoad): void {
    if (!isStaleBundleError(failed.error)) {
      return;
    }
    this.free.pipe(first(Boolean)).subscribe(() =>
      reloadOnStaleBundle(failed, {
        reload: this.reloadAt,
        guardMs: STALE_RELOAD_GUARD_MS,
      })
    );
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
  private readonly location = inject(DOCUMENT).location;

  public override handleError(error: unknown): void {
    super.handleError(error);
    // The recovery is made on the first stale chunk only: the handler is
    // made before the app starts, and any other error must not build it.
    if (isStaleBundleError(error)) {
      this.injector
        .get(StaleBundleRecovery)
        .recover({ error, url: this.location.href });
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
