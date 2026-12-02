// The loading screen's hand-off from index.html to the rendered app.
// `main.ts` imports this module statically, so it imports nothing at
// runtime: the splash itself needs the shared loading-wave core, which only
// the import map that `initFederation` sets up can resolve.
import type { Splash } from './splash';

/** the element in `index.html` that covers the screen while the shell starts */
export const LOADING_SCREEN_ID = 'app-splash';
/** the app's root, `inert` in `index.html` while the screen covers it */
const APP_ROOT = 'app-root';

export interface LoadingScreenDeps {
  /** the splash module, loaded lazily beside the app */
  readonly loadSplash: () => Promise<{
    readonly showSplash: (element: HTMLElement) => Splash;
  }>;
  /** starts the app; settles once it rendered or its start failed */
  readonly startApp: () => Promise<void>;
  /** resolves at the next frame, once the browser painted the app */
  readonly nextFrame: () => Promise<void>;
}

/**
 * Shows the loading wave on the screen element while the app starts, then
 * uncovers the app: the splash fades out, or, where it failed or had not
 * arrived yet, the screen goes at once. A failed start uncovers the app too
 * (its failure was reported where it happened) and rejects with it.
 */
export async function runLoadingScreen(
  doc: Document,
  deps: LoadingScreenDeps
): Promise<void> {
  const screen = doc.getElementById(LOADING_SCREEN_ID);
  let appSettled = false;
  let splash: Splash | undefined;
  if (screen !== null) {
    deps
      .loadSplash()
      .then(({ showSplash }) => {
        if (!appSettled) {
          splash = showSplash(screen);
        }
      })
      .catch((error: unknown) => {
        // the screen still goes once the app has started, just without a wave
        console.error('Failed to show the loading wave:', error);
      });
  }
  try {
    await deps.startApp();
  } finally {
    appSettled = true;
    await deps.nextFrame();
    doc.querySelector(APP_ROOT)?.removeAttribute('inert');
    await (splash?.end() ?? screen?.remove());
  }
}
