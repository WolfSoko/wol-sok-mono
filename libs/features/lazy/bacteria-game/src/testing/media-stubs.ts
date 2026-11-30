/**
 * Stand-ins for media playback and the reduced-motion query, for the specs
 * of the films: jsdom has no media pipeline - its `play()` and `pause()`
 * only log "not implemented" - and no `matchMedia`.
 */

/** How the browser answers `play()` in a spec. */
export interface MediaPlayback {
  readonly play: jest.SpyInstance<Promise<void>, []>;
  readonly pause: jest.SpyInstance<void, []>;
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
  return {
    play,
    pause,
    refuseSound: () => {
      soundRefused = true;
    },
    failWith: (name) => {
      failure = name;
    },
    restore: () => {
      play.mockRestore();
      pause.mockRestore();
    },
  };
}

/** A playback error as a browser throws it: a `DOMException` by its name. */
function playbackError(name: string): Error {
  return Object.assign(new Error(`play() failed: ${name}`), { name });
}

/**
 * Lets the page believe the system asks for less motion, or does not, and
 * returns the way back to a page without `matchMedia`, as jsdom's is.
 */
export function stubReducedMotion(reduce: boolean): () => void {
  const original = globalThis.matchMedia;
  globalThis.matchMedia = ((query: string) => ({
    matches: reduce && query === '(prefers-reduced-motion: reduce)',
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  })) as unknown as typeof matchMedia;
  return () => {
    globalThis.matchMedia = original;
  };
}
