import { stubMediaQuery } from './media-query-stub';

/**
 * Stand-ins for media playback, the reduced-motion query and a page in the
 * background, for the specs of the films: jsdom has no media pipeline -
 * its `play()`, `pause()` and `load()` only log "not implemented" - no
 * `matchMedia`, and its page is never hidden.
 */

/** How the browser answers `play()` in a spec. */
export interface MediaPlayback {
  readonly play: jest.SpyInstance<Promise<void>, []>;
  readonly pause: jest.SpyInstance<void, []>;
  /** `load()`, which a picture is told to let go of its file with. */
  readonly load: jest.SpyInstance<void, []>;
  /**
   * The browser refuses playback with sound from now on, as a tab does
   * before the page's first gesture; a muted picture still plays.
   */
  refuseSound(): void;
  /** Every `play()` fails from now on, with an error of that name. */
  failWith(name: string): void;
  /** Puts jsdom's own methods back. */
  restore(): void;
}

/**
 * Lets every media element of the page "play": `play()` resolves at once,
 * unless told otherwise. No event is fired - a spec dispatches `playing`,
 * `ended` or `error` on the element itself.
 */
export function stubMediaPlayback(): MediaPlayback {
  let soundRefused = false;
  let failure: string | null = null;
  const play = jest
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockImplementation(function (this: HTMLMediaElement) {
      if (failure !== null) {
        return Promise.reject(playbackError(failure));
      }
      return soundRefused && !this.muted
        ? Promise.reject(playbackError('NotAllowedError'))
        : Promise.resolve();
    });
  const pause = jest
    .spyOn(HTMLMediaElement.prototype, 'pause')
    .mockImplementation(() => undefined);
  const load = jest
    .spyOn(HTMLMediaElement.prototype, 'load')
    .mockImplementation(() => undefined);
  return {
    play,
    pause,
    load,
    refuseSound: () => {
      soundRefused = true;
    },
    failWith: (name) => {
      failure = name;
    },
    restore: () => {
      play.mockRestore();
      pause.mockRestore();
      load.mockRestore();
    },
  };
}

/** A playback error as a browser throws it: a `DOMException` by its name. */
function playbackError(name: string): Error {
  return Object.assign(new Error(`play() failed: ${name}`), { name });
}

/**
 * Lets the page believe the system asks for less motion, or does not, and
 * returns the way back to a page that says nothing of it.
 */
export function stubReducedMotion(reduce: boolean): () => void {
  return stubMediaQuery('(prefers-reduced-motion: reduce)', reduce);
}

/**
 * The page goes to the background, or comes back, and hears of it as a
 * browser tells it: `visibilitychange` on the document. A spec that hides
 * the page shows it again when it is done.
 */
export function setPageHidden(hidden: boolean): void {
  Object.defineProperty(document, 'hidden', {
    value: hidden,
    configurable: true,
  });
  document.dispatchEvent(new Event('visibilitychange'));
}
