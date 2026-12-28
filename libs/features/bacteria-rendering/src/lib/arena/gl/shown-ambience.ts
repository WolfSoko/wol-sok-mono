import type { Rect } from '@wolsok/feat-shared-bacteria-engine';
import { AMBIENCE, type DishAmbience } from '../ambience';
import type { Rgb } from '../arena-theme';

/**
 * The dish's ambience as the last frame showed it: kept beside the frame,
 * so copying it to the canvas again shows the same mist. Nothing of it
 * lives on the GPU, so it outlasts a lost context.
 */
export class ShownAmbience {
  /** The ambience while it is on - the frame is copied with its depth then. */
  public dish: DishAmbience | null = null;
  /** True while its mist and bubbles are drawn too, not only its depth. */
  public moves = false;
  /** The wisps of mist in view, four numbers each: centre, radius, opacity. */
  public readonly wisps = new Float32Array(AMBIENCE.wisps * 4);
  public wispCount = 0;
  /** The mist's colour, 0 to 1. */
  public readonly mist = new Float32Array(3);

  /** Takes a frame's ambience, and its wisps in view while it moves. */
  public update(
    dish: DishAmbience | null,
    reducedMotion: boolean,
    view: Rect,
    mist: Rgb
  ): void {
    this.dish = dish;
    this.moves = dish != null && !reducedMotion;
    this.wispCount = 0;
    if (dish == null || !this.moves) {
      return;
    }
    const wisps = this.wisps;
    dish.forEachWisp(view, (x, y, radius, alpha) => {
      const at = this.wispCount++ * 4;
      wisps[at] = x;
      wisps[at + 1] = y;
      wisps[at + 2] = radius;
      wisps[at + 3] = alpha;
    });
    const [r, g, b] = mist;
    this.mist[0] = r / 255;
    this.mist[1] = g / 255;
    this.mist[2] = b / 255;
  }
}
