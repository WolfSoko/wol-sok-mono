import {
  ApplicationInitStatus,
  EnvironmentProviders,
  Provider,
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import {
  provideRouter,
  Routes,
  withEnabledBlockingInitialNavigation,
} from '@angular/router';
import {
  SwUpdate,
  UnrecoverableStateEvent,
  VersionEvent,
} from '@angular/service-worker';
import { PlayInProgress } from '@wolsok/feat-lazy-bac-game';
import { I18nService } from './remote-entry/entry.routes';
import { Subject } from 'rxjs';
import {
  providePwaUpdates,
  RELOAD_PAGE,
  SERVICE_WORKER_SERVES_PAGE,
  START_RELOAD_MARK,
  START_UPDATE_WAIT_MS,
} from './pwa-updates';

const VERSION_READY: VersionEvent = {
  type: 'VERSION_READY',
  currentVersion: { hash: 'old' },
  latestVersion: { hash: 'new' },
};

const UNRECOVERABLE: UnrecoverableStateEvent = {
  type: 'UNRECOVERABLE_STATE',
  reason: 'broken',
};

interface SetUp {
  /** False without a service worker (development, e2e, an old browser). */
  isEnabled?: boolean;
  /** Whether a service worker serves the page: not on the first visit. */
  servesPage?: boolean;
  /** What the start's check finds; a promise of its own to hold it. */
  found?: boolean | Promise<boolean>;
  /** Whether this page is the reload a start made for a new release. */
  reloadedOnStart?: boolean;
}

describe('providePwaUpdates', () => {
  let versionUpdates: Subject<VersionEvent>;
  let unrecoverable: Subject<UnrecoverableStateEvent>;
  let snackAction: Subject<void>;
  let snackBar: { open: jest.Mock };
  let dismiss: jest.Mock;
  let checkForUpdate: jest.Mock;
  let activateUpdate: jest.Mock;
  let reloadPage: jest.Mock;
  let reloadMark: { take: jest.Mock; set: jest.Mock };

  /** Configures the app's providers; nothing has started yet. */
  function configure(
    {
      isEnabled = true,
      servesPage = true,
      found = false,
      reloadedOnStart = false,
    }: SetUp = {},
    app: (Provider | EnvironmentProviders)[] = []
  ): void {
    versionUpdates = new Subject();
    unrecoverable = new Subject();
    snackAction = new Subject();
    dismiss = jest.fn();
    snackBar = {
      open: jest.fn(() => ({ onAction: () => snackAction, dismiss })),
    };
    checkForUpdate = jest.fn(() => Promise.resolve(found));
    activateUpdate = jest.fn(() => Promise.resolve(true));
    reloadPage = jest.fn();
    reloadMark = { take: jest.fn(() => reloadedOnStart), set: jest.fn() };
    TestBed.configureTestingModule({
      providers: [
        providePwaUpdates(),
        {
          provide: SwUpdate,
          useValue: {
            isEnabled,
            versionUpdates,
            unrecoverable,
            checkForUpdate,
            activateUpdate,
          },
        },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: RELOAD_PAGE, useValue: reloadPage },
        { provide: SERVICE_WORKER_SERVES_PAGE, useValue: () => servesPage },
        { provide: START_RELOAD_MARK, useValue: reloadMark },
        ...app,
      ],
    });
  }

  /** Starts the app and waits until the game may start. */
  async function setUp(options: SetUp = {}): Promise<void> {
    configure(options);
    await TestBed.inject(ApplicationInitStatus).donePromise;
  }

  /** Starts the app without waiting: tells whether the start went on. */
  function start(options: SetUp = {}): { done: () => boolean } {
    configure(options);
    let done = false;
    void TestBed.inject(ApplicationInitStatus).donePromise.then(
      () => (done = true)
    );
    return { done: () => done };
  }

  afterEach(() => jest.useRealTimers());

  /** Waits for the game's texts, which the offer loads lazily. */
  async function gameTexts(): Promise<void> {
    await import('./remote-entry/entry.routes');
    await new Promise((resolve) => setTimeout(resolve));
    TestBed.tick();
    await Promise.resolve();
  }

  describe('on start', () => {
    it('loads a new release the service worker found: activates it and reloads once', async () => {
      const app = start({ found: true });
      await flush();

      expect(checkForUpdate).toHaveBeenCalledTimes(1);
      expect(activateUpdate).toHaveBeenCalledTimes(1);
      expect(reloadMark.set).toHaveBeenCalledTimes(1);
      expect(reloadPage).toHaveBeenCalledTimes(1);
      // The old release does not start meanwhile.
      expect(app.done()).toBe(false);
    });

    it('lets the router load the game only once it knows', async () => {
      let answer!: (found: boolean) => void;
      const game = jest.fn(() => Promise.resolve<Routes>([]));
      configure({ found: new Promise((resolve) => (answer = resolve)) }, [
        provideRouter(
          [{ path: '', loadChildren: game }],
          withEnabledBlockingInitialNavigation()
        ),
      ]);
      const started = TestBed.inject(ApplicationInitStatus).donePromise;
      await flush();
      expect(game).not.toHaveBeenCalled();

      answer(false);
      await started;
      expect(game).toHaveBeenCalledTimes(1);
    });

    it('starts the game as it is without a new release', async () => {
      await setUp({ found: false });

      expect(checkForUpdate).toHaveBeenCalledTimes(1);
      expect(activateUpdate).not.toHaveBeenCalled();
      expect(reloadPage).not.toHaveBeenCalled();
    });

    it('starts the game as it is when the check fails, offline say', async () => {
      const error = jest.spyOn(console, 'error').mockImplementation();
      await setUp({ found: Promise.reject(new Error('offline')) });

      expect(reloadPage).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledWith(
        'Update check failed',
        expect.any(Error)
      );
      error.mockRestore();
    });

    it('asks nothing where no service worker serves the page yet', async () => {
      await setUp({ servesPage: false });

      expect(checkForUpdate).not.toHaveBeenCalled();
      expect(reloadPage).not.toHaveBeenCalled();
    });

    it('asks nothing on the page its own reload brought: one reload per start at most', async () => {
      await setUp({ found: true, reloadedOnStart: true });

      expect(reloadMark.take).toHaveBeenCalledTimes(1);
      expect(checkForUpdate).not.toHaveBeenCalled();
      expect(reloadPage).not.toHaveBeenCalled();
    });

    it(`starts the game after ${START_UPDATE_WAIT_MS / 1000} s at most, and offers a release found later`, async () => {
      jest.useFakeTimers();
      let answer!: (found: boolean) => void;
      const app = start({
        found: new Promise((resolve) => (answer = resolve)),
      });
      await jest.advanceTimersByTimeAsync(START_UPDATE_WAIT_MS - 1);
      expect(app.done()).toBe(false);

      await jest.advanceTimersByTimeAsync(1);
      expect(app.done()).toBe(true);

      // The check that came too late reloads nothing: the release it found
      // is offered, as one the hourly check finds.
      answer(true);
      versionUpdates.next(VERSION_READY);
      jest.useRealTimers();
      await gameTexts();
      expect(reloadPage).not.toHaveBeenCalled();
      expect(snackBar.open).toHaveBeenCalledTimes(1);
    });

    it('offers a release that became ready while the start still waited, once the game started', async () => {
      jest.useFakeTimers();
      start({ found: new Promise<boolean>(() => undefined) });
      await jest.advanceTimersByTimeAsync(START_UPDATE_WAIT_MS - 1);
      versionUpdates.next(VERSION_READY);
      await jest.advanceTimersByTimeAsync(0);
      expect(snackBar.open).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(1);
      jest.useRealTimers();
      await gameTexts();
      expect(snackBar.open).toHaveBeenCalledTimes(1);
      expect(reloadPage).not.toHaveBeenCalled();
    });

    it('offers nothing while the start reloads into the new release', async () => {
      start({ found: true });
      versionUpdates.next(VERSION_READY);
      await gameTexts();

      expect(reloadPage).toHaveBeenCalledTimes(1);
      expect(snackBar.open).not.toHaveBeenCalled();
    });
  });

  describe('during a visit', () => {
    it('offers a reload once a new version is ready', async () => {
      await setUp();

      versionUpdates.next({
        type: 'VERSION_DETECTED',
        version: { hash: 'new' },
      });
      expect(snackBar.open).not.toHaveBeenCalled();

      versionUpdates.next(VERSION_READY);
      await gameTexts();
      expect(snackBar.open).toHaveBeenCalledWith(
        'A new version of the game is ready',
        'Reload'
      );
      expect(reloadPage).not.toHaveBeenCalled();

      snackAction.next();
      expect(reloadPage).toHaveBeenCalledTimes(1);
    });

    it('offers the reload in the language the game speaks', async () => {
      await setUp();
      TestBed.inject(I18nService).setLanguage('de');

      versionUpdates.next(VERSION_READY);
      await gameTexts();
      expect(snackBar.open).toHaveBeenCalledWith(
        'Eine neue Version des Spiels ist da',
        'Neu laden'
      );
    });

    it('reloads when the service worker cannot serve the app any more', async () => {
      await setUp();

      unrecoverable.next(UNRECOVERABLE);
      await gameTexts();
      expect(reloadPage).toHaveBeenCalledTimes(1);
    });

    it('looks for a new version every hour', async () => {
      jest.useFakeTimers();
      await setUp({ servesPage: false });
      await jest.advanceTimersByTimeAsync(0);
      expect(checkForUpdate).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(60 * 60 * 1000);
      expect(checkForUpdate).toHaveBeenCalledTimes(1);
    });
  });

  describe('during a match or a replay', () => {
    /** Holds the page as the stage does while a match is on. */
    function holdMatch(): { end: () => void } {
      const running = signal(true);
      const stage = createEnvironmentInjector(
        [],
        TestBed.inject(EnvironmentInjector)
      );
      runInInjectionContext(stage, () =>
        TestBed.inject(PlayInProgress).holdWhile(running)
      );
      TestBed.tick();
      return { end: () => running.set(false) };
    }

    it('neither offers nor reloads, and does once the player is out of it', async () => {
      await setUp();
      const match = holdMatch();

      versionUpdates.next(VERSION_READY);
      unrecoverable.next(UNRECOVERABLE);
      await gameTexts();
      expect(snackBar.open).not.toHaveBeenCalled();
      expect(reloadPage).not.toHaveBeenCalled();

      match.end();
      await gameTexts();
      expect(snackBar.open).toHaveBeenCalledTimes(1);
      expect(reloadPage).toHaveBeenCalledTimes(1);
    });

    it('takes an offer shown in the menu away as a match starts, and shows it again after', async () => {
      await setUp();
      versionUpdates.next(VERSION_READY);
      await gameTexts();
      expect(snackBar.open).toHaveBeenCalledTimes(1);

      const match = holdMatch();
      await gameTexts();
      expect(dismiss).toHaveBeenCalledTimes(1);

      match.end();
      await gameTexts();
      expect(snackBar.open).toHaveBeenCalledTimes(2);
      snackAction.next();
      expect(reloadPage).toHaveBeenCalledTimes(1);
    });
  });

  it('does nothing without a service worker', async () => {
    await setUp({ isEnabled: false });

    versionUpdates.next(VERSION_READY);
    unrecoverable.next(UNRECOVERABLE);
    await gameTexts();
    expect(checkForUpdate).not.toHaveBeenCalled();
    expect(snackBar.open).not.toHaveBeenCalled();
    expect(reloadPage).not.toHaveBeenCalled();
  });
});

describe('START_RELOAD_MARK', () => {
  it('keeps the mark over the reload, in the page’s history, for one start', () => {
    history.replaceState({ navigationId: 1 }, '');
    const mark = TestBed.inject(START_RELOAD_MARK);
    expect(mark.take()).toBe(false);

    mark.set();
    expect(history.state).toMatchObject({ navigationId: 1 });
    expect(mark.take()).toBe(true);
    expect(mark.take()).toBe(false);
    expect(history.state).toEqual({ navigationId: 1 });
  });
});

/** Lets the promises the start chains settle. */
async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
}
