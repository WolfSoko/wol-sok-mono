import { DOCUMENT, ErrorHandler, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, Routes } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { PlayInProgress } from '@wolsok/feat-lazy-bac-game';
import {
  provideGameErrorHandler,
  RELOAD_AT,
  withStaleBundleRecovery,
} from './stale-bundles';

/** What Chrome throws for an `import()` whose file a release removed. */
const GONE = new TypeError(
  'Failed to fetch dynamically imported module: https://x/chunk-OLD.js'
);

describe('provideGameErrorHandler', () => {
  let reloadAt: jest.Mock;
  let logged: jest.SpyInstance;

  function setUp(routes: Routes = []): Router {
    reloadAt = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        provideGameErrorHandler(),
        provideRouter(routes, withStaleBundleRecovery()),
        // No service worker: the start's check has nothing to wait for.
        { provide: SwUpdate, useValue: { isEnabled: false } },
        { provide: RELOAD_AT, useValue: reloadAt },
      ],
    });
    return TestBed.inject(Router);
  }

  /** Holds the page as the stage does while a match is on. */
  function holdMatch(): { end: () => void } {
    const running = signal(true);
    TestBed.runInInjectionContext(() =>
      TestBed.inject(PlayInProgress).holdWhile(running)
    );
    return { end: () => running.set(false) };
  }

  /** Lets the recovery see the player free and reload. */
  async function settle(): Promise<void> {
    for (let i = 0; i < 10; i++) {
      TestBed.tick();
      await Promise.resolve();
    }
  }

  beforeEach(() => {
    sessionStorage.clear();
    logged = jest.spyOn(console, 'error').mockImplementation();
  });

  afterEach(() => logged.mockRestore());

  describe('a lazy route whose chunk is gone', () => {
    const routes: Routes = [
      { path: 'privacy', loadComponent: () => Promise.reject(GONE) },
      {
        path: 'broken',
        loadComponent: () => Promise.reject(new Error('boom')),
      },
    ];

    it('reloads the page at the route once, which loads the new release', async () => {
      const router = setUp(routes);

      await router.navigateByUrl('/privacy').catch(() => undefined);
      await settle();
      await router.navigateByUrl('/privacy').catch(() => undefined);
      await settle();

      expect(reloadAt).toHaveBeenCalledTimes(1);
      expect(reloadAt).toHaveBeenCalledWith('/privacy');
    });

    it('waits for the end of a match before it reloads', async () => {
      const router = setUp(routes);
      const match = holdMatch();

      await router.navigateByUrl('/privacy').catch(() => undefined);
      await settle();
      expect(reloadAt).not.toHaveBeenCalled();

      match.end();
      await settle();
      expect(reloadAt).toHaveBeenCalledWith('/privacy');
    });

    it('leaves a route that fails otherwise alone', async () => {
      const router = setUp(routes);

      await router.navigateByUrl('/broken').catch(() => undefined);
      await settle();

      expect(reloadAt).not.toHaveBeenCalled();
    });
  });

  describe('a @defer block whose chunk is gone', () => {
    it('reloads the page where it is, and still logs the error', async () => {
      setUp();

      TestBed.inject(ErrorHandler).handleError(new Error('NG0750'));
      await settle();

      expect(reloadAt).toHaveBeenCalledWith(location.href);
      expect(logged).toHaveBeenCalled();
    });

    it('reloads nothing for other errors', async () => {
      setUp();

      TestBed.inject(ErrorHandler).handleError(new Error('boom'));
      await settle();

      expect(reloadAt).not.toHaveBeenCalled();
      expect(logged).toHaveBeenCalled();
    });
  });
});

describe('RELOAD_AT', () => {
  function reloadAtWith(href: string): {
    reloadAt: (url: string) => void;
    reload: jest.Mock;
    assign: jest.Mock;
  } {
    const reload = jest.fn();
    const assign = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: DOCUMENT, useValue: { location: { href, reload, assign } } },
      ],
    });
    return { reloadAt: TestBed.inject(RELOAD_AT), reload, assign };
  }

  it('opens another URL', () => {
    const { reloadAt, reload, assign } = reloadAtWith('https://x/');
    reloadAt('/privacy');
    expect(assign).toHaveBeenCalledWith('/privacy');
    expect(reload).not.toHaveBeenCalled();
  });

  it('reloads the page’s own URL, which with a hash would only jump', () => {
    const page = 'https://x/#friend=abc';
    const { reloadAt, reload, assign } = reloadAtWith(page);
    reloadAt(page);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
  });
});
