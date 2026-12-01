import { runLoadingScreen, LoadingScreenDeps } from './loading-screen';
import type { Splash } from './splash';

describe('runLoadingScreen', () => {
  let screen: HTMLElement;
  let app: HTMLElement;

  beforeEach(() => {
    document.body.innerHTML =
      '<div id="app-splash"></div><app-root inert></app-root>';
    screen = document.getElementById('app-splash') as HTMLElement;
    app = document.querySelector('app-root') as HTMLElement;
    jest.spyOn(console, 'error').mockImplementation();
  });

  afterEach(() => jest.restoreAllMocks());

  function deferred<T>() {
    let resolve: (value: T) => void = () => undefined;
    let reject: (error: unknown) => void = () => undefined;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  function fakeSplash(): jest.Mocked<Splash> {
    return { end: jest.fn(async () => screen.remove()) };
  }

  function deps(overrides: Partial<LoadingScreenDeps> = {}): LoadingScreenDeps {
    const splash = fakeSplash();
    return {
      loadSplash: async () => ({ showSplash: () => splash }),
      startApp: async () => undefined,
      nextFrame: async () => undefined,
      ...overrides,
    };
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve));

  it('shows the splash on the screen element and ends it once the app started', async () => {
    const splash = fakeSplash();
    const showSplash = jest.fn(() => splash);
    const app$ = deferred<void>();
    const run = runLoadingScreen(
      document,
      deps({
        loadSplash: async () => ({ showSplash }),
        startApp: () => app$.promise,
      })
    );
    await settle();

    expect(showSplash).toHaveBeenCalledWith(screen);
    expect(splash.end).not.toHaveBeenCalled();
    expect(app.hasAttribute('inert')).toBe(true);

    app$.resolve();
    await run;

    expect(splash.end).toHaveBeenCalledTimes(1);
    expect(app.hasAttribute('inert')).toBe(false);
  });

  it('removes the screen itself when the splash fails to load', async () => {
    await runLoadingScreen(
      document,
      deps({ loadSplash: () => Promise.reject(new Error('chunk failed')) })
    );

    expect(screen.isConnected).toBe(false);
    expect(app.hasAttribute('inert')).toBe(false);
    expect(console.error).toHaveBeenCalled();
  });

  it('removes the screen itself when the splash throws while starting', async () => {
    await runLoadingScreen(
      document,
      deps({
        loadSplash: async () => ({
          showSplash: () => {
            throw new Error('no wave');
          },
        }),
      })
    );

    expect(screen.isConnected).toBe(false);
  });

  it('never shows a splash that arrives after the app started', async () => {
    const module$ = deferred<{ showSplash: jest.Mock }>();
    const showSplash = jest.fn();

    await runLoadingScreen(
      document,
      deps({ loadSplash: () => module$.promise })
    );
    module$.resolve({ showSplash });
    await settle();

    expect(screen.isConnected).toBe(false);
    expect(showSplash).not.toHaveBeenCalled();
  });

  it('waits a frame after the start, so the app has painted', async () => {
    const frame$ = deferred<void>();
    const run = runLoadingScreen(
      document,
      deps({ nextFrame: () => frame$.promise })
    );
    await settle();

    expect(screen.isConnected).toBe(true);
    frame$.resolve();
    await run;
    expect(screen.isConnected).toBe(false);
  });

  it('uncovers the app after a failed start too and passes the failure on', async () => {
    const failure = new Error('bootstrap chunk failed');

    await expect(
      runLoadingScreen(
        document,
        deps({ startApp: () => Promise.reject(failure) })
      )
    ).rejects.toBe(failure);

    expect(screen.isConnected).toBe(false);
    expect(app.hasAttribute('inert')).toBe(false);
  });

  it('does nothing without a screen element', async () => {
    screen.remove();
    const showSplash = jest.fn();

    await runLoadingScreen(
      document,
      deps({ loadSplash: async () => ({ showSplash }) })
    );

    expect(showSplash).not.toHaveBeenCalled();
  });
});
