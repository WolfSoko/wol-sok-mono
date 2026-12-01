import {
  LoadingWaveHandle,
  LoadingWaveOptions,
  startLoadingWave,
} from '@wolsok/loading-wave/core';
import {
  deviceStorage,
  KeyValueStorage,
  readStored,
  writeStored,
} from '@wolsok/utils-browser-storage';
import {
  loadSplashShader,
  pickSplashShader,
  ShadersEntry,
} from './splash-shader';

/** the shader shown on the load before, so the next load shows another */
export const SPLASH_SHADER_KEY = 'angular-examples.splash-shader';
/** set on the element when it fades out (`styles/_app-splash.scss`) */
export const SPLASH_ENDING_CLASS = 'app-splash--ending';
/**
 * a little longer than the fade in `_app-splash.scss` (400 ms): the
 * element goes then even when no `transitionend` comes
 */
export const SPLASH_FADE_TIMEOUT_MS = 600;

/** the look of the wave on the splash; its dots take the element's colour */
const SPLASH_WAVE_OPTIONS: Partial<LoadingWaveOptions> = {
  accentColor: 'var(--mat-sys-tertiary)',
  afterLoading: 'hide',
};

/** what the splash runs on, injected so the specs need no browser */
export interface SplashDeps {
  readonly startWave: (
    host: HTMLElement,
    options: Partial<LoadingWaveOptions>
  ) => LoadingWaveHandle;
  readonly importShaders: () => Promise<ShadersEntry>;
  readonly storage: KeyValueStorage | undefined;
  /** a number from 0 to 1, as `Math.random` */
  readonly random: () => number;
  readonly reducedMotion: () => boolean;
  readonly setTimer: (callback: () => void, ms: number) => void;
}

/** the running splash */
export interface Splash {
  /**
   * fades the splash out over the rendered app, then removes it and its
   * wave; a second call gets the first one's promise
   */
  end(): Promise<void>;
}

/**
 * Starts the loading wave on `element` with a shader other than the last
 * load's. The wave starts once that shader is there (the ripple at once,
 * a built-in one after the lazy shaders entry loaded).
 */
export function startSplash(element: HTMLElement, deps: SplashDeps): Splash {
  const name = pickSplashShader(
    deps.random(),
    readStored(SPLASH_SHADER_KEY, deps.storage)
  );
  writeStored(SPLASH_SHADER_KEY, name, deps.storage);

  let ending = false;
  let wave: LoadingWaveHandle | undefined;
  void loadSplashShader(name, deps.importShaders).then((shader) => {
    if (!ending) {
      wave = deps.startWave(element, { ...SPLASH_WAVE_OPTIONS, shader });
    }
  });

  let ended: Promise<void> | undefined;
  const end = async (): Promise<void> => {
    ending = true;
    if (!deps.reducedMotion()) {
      await fadeOut(element, deps.setTimer);
    }
    try {
      wave?.dispose();
    } finally {
      // whatever the wave does, the app must not stay covered
      element.remove();
    }
  };
  return {
    end: () => (ended ??= end()),
  };
}

/** the splash on `element` (the loading screen), on the browser's APIs */
export function showSplash(element: HTMLElement): Splash {
  const view = element.ownerDocument.defaultView;
  return startSplash(element, {
    startWave: startLoadingWave,
    importShaders: () => import('@wolsok/loading-wave/shaders'),
    storage: deviceStorage(),
    random: Math.random,
    reducedMotion: () =>
      view?.matchMedia('(prefers-reduced-motion: reduce)').matches ?? false,
    setTimer: (callback, ms) => void setTimeout(callback, ms),
  });
}

/**
 * Starts the element's fade (the class turns its opacity to 0 and its
 * pointer events off) and resolves when it has run.
 */
function fadeOut(
  element: HTMLElement,
  setTimer: SplashDeps['setTimer']
): Promise<void> {
  return new Promise((resolve) => {
    const finish = (event: Event): void => {
      if (event.target === element) {
        element.removeEventListener('transitionend', finish);
        resolve();
      }
    };
    element.addEventListener('transitionend', finish);
    setTimer(() => {
      element.removeEventListener('transitionend', finish);
      resolve();
    }, SPLASH_FADE_TIMEOUT_MS);
    element.classList.add(SPLASH_ENDING_CLASS);
  });
}
