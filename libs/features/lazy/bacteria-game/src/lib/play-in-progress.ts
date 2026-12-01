import {
  computed,
  effect,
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
  private readonly holds = signal(0);

  /** True while any part holds the player's match or replay. */
  public readonly active: Signal<boolean> = computed(() => this.holds() > 0);

  /**
   * Holds while `on` is true, and lets go once it turns false or the caller
   * is destroyed. Call it in an injection context.
   */
  public holdWhile(on: () => boolean): void {
    // The caller's effect (outside an injection context it throws): it
    // ends, and its cleanup lets go, with the caller.
    effect((onCleanup) => {
      if (!on()) {
        return;
      }
      this.holds.update((count) => count + 1);
      onCleanup(() => this.holds.update((count) => count - 1));
    });
  }
}
