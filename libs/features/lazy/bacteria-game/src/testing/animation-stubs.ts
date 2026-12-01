/**
 * A stand-in for the Web Animations API, which jsdom lacks, for the specs
 * of what waits for an animation to play out.
 */

/** The page's animations, in a spec's hands. */
export interface StubbedAnimations {
  /** How many animations run right now. */
  running(): number;
  /**
   * Every animation that runs has played out, as the browser tells it:
   * `onfinish` is called and `finished` resolves. Resolves once what
   * waited for them has gone on - with real timers only.
   */
  finish(): Promise<void>;
  /** Gives the page back without `animate`, as jsdom's is. */
  restore(): void;
}

/** An animation that runs until the spec ends it. */
interface RunningAnimation {
  readonly animation: Animation;
  readonly finish: () => void;
}

/**
 * Lets every element of the page animate: `animate()` returns an animation
 * that runs until the spec says it has played out.
 */
export function stubAnimations(): StubbedAnimations {
  let running: RunningAnimation[] = [];
  Object.defineProperty(Element.prototype, 'animate', {
    value: () => {
      const started = startAnimation();
      running.push(started);
      return started.animation;
    },
    configurable: true,
  });
  return {
    running: () => running.length,
    finish: async () => {
      const over = running;
      running = [];
      over.forEach(({ finish }) => finish());
      await new Promise((resolve) => setTimeout(resolve));
    },
    restore: () => {
      Reflect.deleteProperty(Element.prototype, 'animate');
    },
  };
}

function startAnimation(): RunningAnimation {
  let resolve: () => void = () => undefined;
  const finished = new Promise<void>((done) => (resolve = done));
  const animation = { finished, onfinish: null } as unknown as Animation;
  return {
    animation,
    finish: () => {
      animation.onfinish?.call(animation, new Event('finish') as never);
      resolve();
    },
  };
}
