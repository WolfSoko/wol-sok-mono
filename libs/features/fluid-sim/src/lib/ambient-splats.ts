import { SplatRequest } from './splats';

/** How far a random splat pushes, in screen shares, at most. */
const RANDOM_SPLAT_PUSH = 0.03;
/** Random splats keep this far from the edges. */
const EDGE_MARGIN = 0.1;
/** The weakest random splat pushes this share of the strongest. */
const MIN_PUSH_SHARE = 0.4;

/** A splat at a random place, pushing in a random direction. */
export function randomSplat(random: () => number): SplatRequest {
  const angle = random() * Math.PI * 2;
  const push =
    RANDOM_SPLAT_PUSH * (MIN_PUSH_SHARE + (1 - MIN_PUSH_SHARE) * random());
  return {
    x: EDGE_MARGIN + random() * (1 - 2 * EDGE_MARGIN),
    y: EDGE_MARGIN + random() * (1 - 2 * EDGE_MARGIN),
    dx: Math.cos(angle) * push,
    dy: Math.sin(angle) * push,
    colorSeed: random(),
  };
}

/**
 * Random splats at a steady rate, so the fluid moves by itself: the live
 * background. Fractions of a splat carry over to the next frame.
 */
export class AmbientSplats {
  private owed = 0;

  public constructor(private readonly random: () => number = Math.random) {}

  /** The splats due after `dt` seconds at `rate` splats per second. */
  public tick(dt: number, rate: number): SplatRequest[] {
    if (rate <= 0) {
      this.owed = 0;
      return [];
    }
    this.owed += dt * rate;
    // the epsilon keeps sums like 60 × (2 / 60) from landing just below 2
    const due = Math.floor(this.owed + 1e-9);
    this.owed = Math.max(0, this.owed - due);
    return Array.from({ length: due }, () => randomSplat(this.random));
  }
}
