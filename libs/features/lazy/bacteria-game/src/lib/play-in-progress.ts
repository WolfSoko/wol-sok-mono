import {
  computed,
  DestroyRef,
  inject,
  Injectable,
  signal,
  type Signal,
} from '@angular/core';

/**
 * Tells whether the player is in a match or watches a replay - something a
 * reload of the page would end. The game's site holds back its update
 * offer and its reloads meanwhile (#3340); inside the shell nothing asks.
 *
 * The parts that start such a moment hold it ({@link holdWhile}): the stage
 * while a match is on, paused too, and the replay viewer while it shows.
 */
@Injectable({ providedIn: 'root' })
export class PlayInProgress {
  /** What each holder says, read live: no effect stands in between. */
  private readonly holders = signal<readonly (() => boolean)[]>([]);

  /** True while any part holds the player's match or replay. */
  public readonly active: Signal<boolean> = computed(() =>
    this.holders().some((holds) => holds())
  );

  /**
   * Holds while `on` is true, until the caller is destroyed. Call it in an
   * injection context; `on` may read signals.
   */
  public holdWhile(on: () => boolean): void {
    const destroyRef = inject(DestroyRef);
    this.holders.update((holders) => [...holders, on]);
    destroyRef.onDestroy(() =>
      this.holders.update((holders) => holders.filter((holds) => holds !== on))
    );
  }
}
