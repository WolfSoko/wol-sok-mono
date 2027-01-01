import {
  computed,
  effect,
  inject,
  Injectable,
  InjectionToken,
  signal,
} from '@angular/core';
import {
  RayPick,
  RayState,
  SIDE_IDS,
  SideId,
  WalkStep,
} from '@wolsok/feat-shared-bvh-lab';

/** Steps per second. */
export const PLAY_SPEEDS = [
  { stepsPerSecond: 2, label: 'Slow' },
  { stepsPerSecond: 8, label: 'Medium' },
  { stepsPerSecond: 30, label: 'Fast' },
] as const;

/** Whether the system asks for less motion. */
export const REDUCED_MOTION = new InjectionToken<boolean>('REDUCED_MOTION', {
  factory: () =>
    globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ??
    false,
});

/** Where one side's walk stands. */
export interface WalkProgress {
  readonly side: SideId;
  readonly steps: readonly WalkStep[];
  /** the step on show, its last one once the walk is over */
  readonly index: number;
  readonly finished: boolean;
}

/**
 * Goes through the walks of the followed ray. Both sides share the position,
 * so with two variants it is a race: the position after a walk's last step is
 * where that side is done.
 */
@Injectable()
export class RayPlayer {
  private readonly reducedMotion = inject(REDUCED_MOTION);
  private lastPick: RayPick | null = null;

  public readonly ray = signal<RayState | null>(null);
  /** 0 is the first step, `end` the place after the last */
  public readonly position = signal(0);
  public readonly playing = signal(false);
  public readonly stepsPerSecond = signal<number>(
    PLAY_SPEEDS[1].stepsPerSecond
  );
  /** what the visitor wants; a movement of its own, so off for less motion */
  private readonly wantsClose = signal(!this.reducedMotion);
  /** the camera was moved by hand, which holds until the next ray */
  private readonly released = signal(false);
  /** whether the camera follows the boxes */
  public readonly stayClose = computed(
    () => this.wantsClose() && !this.released()
  );

  /**
   * The place after the last step of the longer walk. Keeps its value while
   * the walks are recorded again through another tree.
   */
  public readonly end = signal(0);
  public readonly progress = computed<readonly WalkProgress[]>(() => {
    const walks = this.ray()?.walks;
    return SIDE_IDS.flatMap((side) => {
      const steps = walks?.[side];
      const last = (steps?.length ?? 0) - 1;
      return steps && last >= 0
        ? [
            {
              side,
              steps,
              index: Math.min(this.position(), last),
              finished: this.position() > last,
            },
          ]
        : [];
    });
  });

  public constructor() {
    effect((onCleanup) => {
      if (this.playing()) {
        const timer = setInterval(
          () => this.advance(),
          1000 / this.stepsPerSecond()
        );
        onCleanup(() => clearInterval(timer));
      }
    });
  }

  public receive(ray: RayState | null): void {
    if (ray?.pick !== this.lastPick) {
      this.position.set(0);
      this.playing.set(false);
      this.released.set(false);
      this.lastPick = ray?.pick ?? null;
    }
    this.ray.set(ray);
    const longest = Math.max(
      ...SIDE_IDS.map((side) => ray?.walks[side]?.length ?? 0)
    );
    // with a side still missing the longer walk may be the one to come
    if (ray?.complete && longest > 0) {
      this.end.set(longest);
      // another tree may have a shorter walk
      this.position.update((position) => Math.min(position, this.end()));
    }
  }

  public followClosely(close: boolean): void {
    this.wantsClose.set(close);
    this.released.set(false);
  }

  /** The camera was moved by hand: it stays where it was put. */
  public release(): void {
    this.released.set(true);
  }

  /** Goes to a position by hand, which ends playing. */
  public goTo(position: number): void {
    this.playing.set(false);
    this.position.set(Math.min(this.end(), Math.max(0, position)));
  }

  public togglePlay(): void {
    if (!this.playing() && this.position() >= this.end()) {
      this.position.set(0);
    }
    this.playing.update((playing) => !playing);
  }

  private advance(): void {
    if (!this.ray()?.complete) {
      // a walk is being recorded again
      return;
    }
    this.position.update((position) => Math.min(this.end(), position + 1));
    if (this.position() >= this.end()) {
      this.playing.set(false);
    }
  }
}
