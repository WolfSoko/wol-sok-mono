import { LOCATION_INITIALIZED } from '@angular/common';
import {
  ApplicationRef,
  DestroyRef,
  DOCUMENT,
  EnvironmentProviders,
  inject,
  InjectionToken,
  Injector,
  makeEnvironmentProviders,
  provideAppInitializer,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SwUpdate } from '@angular/service-worker';
import { PlayInProgress } from '@wolsok/feat-lazy-bac-game';
import {
  defer,
  distinctUntilChanged,
  EMPTY,
  filter,
  first,
  firstValueFrom,
  from,
  interval,
  map,
  Observable,
  of,
  startWith,
  switchMap,
  tap,
  timeout,
} from 'rxjs';

/** An installed game can stay open for days, so look for releases hourly. */
const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000;

/**
 * How long a start waits for the service worker to find and download a new
 * release (#3340). Usually it answers in one small request; on a line too
 * slow for the download the installed release starts, and the new one is
 * offered once it is ready.
 */
export const START_UPDATE_WAIT_MS = 10_000;

/** Reloads the page, so the service worker serves the latest version. */
export const RELOAD_PAGE = new InjectionToken<() => void>('RELOAD_PAGE', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    return () => document.location.reload();
  },
});

/**
 * Tells whether a service worker serves this page. Only then can a start
 * ask it for a new release: on the first visit it registers only once the
 * app is stable, and a check would wait for it until then.
 */
export const SERVICE_WORKER_SERVES_PAGE = new InjectionToken<() => boolean>(
  'SERVICE_WORKER_SERVES_PAGE',
  {
    providedIn: 'root',
    factory: () => {
      const navigator = inject(DOCUMENT).defaultView?.navigator;
      return () => navigator?.serviceWorker?.controller != null;
    },
  }
);

/** The mark a start leaves on the page it reloads for a new release. */
export interface StartReloadMark {
  /** True on the page a start reloaded; takes the mark away. */
  take(): boolean;
  /** Marks the page before the start reloads it. */
  set(): void;
}

const RELOADED_FOR_RELEASE = 'bacteriaWarsReloadedForRelease';

/**
 * Keeps the mark in the history entry's state, which a reload keeps and a
 * new start of the app does not have: one reload per start at most.
 */
export const START_RELOAD_MARK = new InjectionToken<StartReloadMark>(
  'START_RELOAD_MARK',
  {
    providedIn: 'root',
    factory: () => {
      const history = inject(DOCUMENT).defaultView?.history;
      const state = (): Record<string, unknown> => ({ ...history?.state });
      return {
        take: () => {
          const { [RELOADED_FOR_RELEASE]: marked, ...rest } = state();
          if (marked === true) {
            history?.replaceState(rest, '');
          }
          return marked === true;
        },
        set: () =>
          history?.replaceState(
            { ...state(), [RELOADED_FOR_RELEASE]: true },
            ''
          ),
      };
    },
  }
);

/**
 * The start's look for a new release: resolves once the game may start,
 * never where the start reloads into the new release.
 */
const START_CHECK = new InjectionToken<Promise<void>>('START_CHECK', {
  providedIn: 'root',
  factory: () => checkOnStart(),
});

/**
 * Keeps the installed game on the latest release (#3340).
 *
 * - On start, while the loading screen shows and before the router loads
 *   the game, it asks the service worker for a new release, for
 *   {@link START_UPDATE_WAIT_MS} at most, and reloads into one it found:
 *   the player lands in the new release, which the old one never talks to
 *   the new backend for.
 * - A release found later (the hourly check, a start that waited too
 *   long) is offered with a reload the player picks the moment for; a
 *   broken cache, which the service worker cannot serve from any more,
 *   forces one. Neither while a match or a replay runs
 *   ({@link PlayInProgress}): both wait for the player to be out of it.
 */
export function providePwaUpdates(): EnvironmentProviders {
  return makeEnvironmentProviders([
    // The router's first navigation, which loads the game, waits for it.
    { provide: LOCATION_INITIALIZED, useFactory: () => inject(START_CHECK) },
    provideAppInitializer(() => {
      if (!inject(SwUpdate).isEnabled) {
        return;
      }
      followReleases();
      return inject(START_CHECK);
    }),
  ]);
}

async function checkOnStart(): Promise<void> {
  const swUpdate = inject(SwUpdate);
  const reloadMark = inject(START_RELOAD_MARK);
  const reloadPage = inject(RELOAD_PAGE);
  // Taken on every start, so the mark never outlives the reload it made.
  const reloaded = reloadMark.take();
  const servesPage = inject(SERVICE_WORKER_SERVES_PAGE)();
  if (!swUpdate.isEnabled || reloaded || !servesPage) {
    return;
  }
  if (!(await newReleaseFound(swUpdate))) {
    return;
  }
  // The reload's navigation gets the release the service worker installed
  // last, so the page needs no activateUpdate().
  reloadMark.set();
  reloadPage();
  // The old release does not start while the page goes.
  await new Promise<never>(() => undefined);
}

/** True once the service worker installed a new release, false on time. */
function newReleaseFound(swUpdate: SwUpdate): Promise<boolean> {
  const check = swUpdate.checkForUpdate().catch((error) => {
    console.error('Update check failed', error);
    return false;
  });
  return firstValueFrom(
    from(check).pipe(
      timeout({ first: START_UPDATE_WAIT_MS, with: () => of(false) })
    )
  );
}

/** Offers, or forces, the reload into a release the visit came to have. */
function followReleases(): void {
  const swUpdate = inject(SwUpdate);
  const reloadPage = inject(RELOAD_PAGE);
  const destroyRef = inject(DestroyRef);
  const free = playerFree();
  const offer = reloadOffer();

  swUpdate.versionUpdates
    .pipe(
      tap((event) => {
        if (event.type === 'VERSION_INSTALLATION_FAILED') {
          console.error('Could not install the new version', event.error);
        }
      }),
      filter((event) => event.type === 'VERSION_READY'),
      // Shown while the player is free; a match or replay that starts takes
      // it away, and it comes back after.
      switchMap(() =>
        free.pipe(
          switchMap((isFree) => (isFree ? offer : EMPTY)),
          first()
        )
      ),
      takeUntilDestroyed(destroyRef)
    )
    .subscribe(reloadPage);

  swUpdate.unrecoverable
    .pipe(
      switchMap(() => free.pipe(first(Boolean))),
      takeUntilDestroyed(destroyRef)
    )
    .subscribe(reloadPage);

  inject(ApplicationRef)
    .isStable.pipe(
      first((isStable) => isStable),
      switchMap(() => interval(UPDATE_CHECK_INTERVAL_MS)),
      takeUntilDestroyed(destroyRef)
    )
    .subscribe(() =>
      swUpdate
        .checkForUpdate()
        .catch((error) => console.error('Update check failed', error))
    );
}

/**
 * Whether no match or replay runs, from the moment the game started (never
 * while the start reloads), as it is now on every change.
 */
function playerFree(): Observable<boolean> {
  const active = inject(PlayInProgress).active;
  // Each change is read anew from the signal: the observable's own value
  // may lag behind it until its effect ran.
  const changes = toObservable(active);
  return from(inject(START_CHECK)).pipe(
    switchMap(() => changes.pipe(startWith(null))),
    map(() => !active()),
    distinctUntilChanged()
  );
}

/**
 * The reload offer: shown on subscription, taken away on unsubscription;
 * emits when the player takes it.
 */
function reloadOffer(): Observable<unknown> {
  const snackBar = inject(MatSnackBar);
  const injector = inject(Injector);
  // In the game's language, which its settings choose. The game is loaded
  // lazily, with its routes, so its texts come only now and never with the
  // privacy page.
  return defer(() => import('./remote-entry/entry.routes')).pipe(
    switchMap(
      ({ I18nService }) =>
        new Observable<void>((taken) => {
          const i18n = injector.get(I18nService);
          const shown = snackBar.open(
            i18n.t('stage.update.ready'),
            i18n.t('stage.update.reload')
          );
          const action = shown.onAction().subscribe(() => taken.next());
          return () => {
            action.unsubscribe();
            shown.dismiss();
          };
        })
    )
  );
}
