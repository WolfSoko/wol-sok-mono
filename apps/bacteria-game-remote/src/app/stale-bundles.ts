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
import { reportError } from '@wolsok/shared-error-reports';
import {
  FailedLoad,
  isStaleBundleError,
  reloadOnStaleBundle,
} from '@wolsok/utils-stale-bundle';
import { first } from 'rxjs';
import { playerFree } from './pwa-updates';

/** Opens a URL in this page, which loads the release served there. */
export const RELOAD_AT = new InjectionToken<(url: string) => void>(
  'RELOAD_AT',
  {
    providedIn: 'root',
    factory: () => {
      const location = inject(DOCUMENT).location;
      return (url) => location.assign(url);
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
    this.free
      .pipe(first(Boolean))
      .subscribe(() => reloadOnStaleBundle(failed, { reload: this.reloadAt }));
  }
}

/**
 * Angular's handler, which logs the error, a report of it (where the app
 * started error reports) and the recovery from a `@defer` block whose
 * chunk is gone, which reaches only this handler.
 */
@Injectable()
class GameErrorHandler extends ErrorHandler {
  // Taken on the first error: the handler is made before the app starts.
  private readonly injector = inject(Injector);
  private readonly location = inject(DOCUMENT).location;

  public override handleError(error: unknown): void {
    super.handleError(error);
    reportError(error);
    this.injector
      .get(StaleBundleRecovery)
      .recover({ error, url: this.location.href });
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
