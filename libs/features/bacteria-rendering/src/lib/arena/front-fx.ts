import type { BlockCounts, Rect } from '@wolsok/feat-shared-bacteria-engine';
import { Rgb } from './arena-theme';
import { hash, mix } from './canvas-math';
import { Front, FrontTracker } from './fronts';
import { MarkLayer } from './weapon-fx';

/** What a frame hands the fronts - see `ArenaFrame`. */
export interface FrontFrame {
  deltaTimeSec: number;
  timeSec: number;
  reducedMotion: boolean;
  view: Rect;
  /** The simulation's block counts, per colony in the order of `colonies`. */
  blockCounts?: BlockCounts | null;
  /** Each colony's colour, RGBA. */
  colonies: readonly { color: readonly number[] }[];
  particleBudget: number;
}

/** The most fronts drawn at once, and the budget's share they take. */
const MAX_FRONTS = 48;
const BUDGET_PER_FRONT = 5;

/** Half the angle between a chevron's arms, in radians. */
const ARM_SPREAD = 0.7;
/** A chevron's arm, in blocks: its length at the faintest and the clearest front. */
const ARM_LENGTH = { faint: 0.6, clear: 1.05 };
/** Half an arm's width, in blocks. */
const ARM_HALF_WIDTH = 0.11;
/** How far a chevron sways forward and back, in blocks, and how fast. */
const SWAY = 0.14;
const SWAY_PER_SEC = 1.3;
/** The glow along a front: its radius in blocks, its opacity at full strength. */
const GLOW_RADIUS = 1.1;
const GLOW_ALPHA = 0.55;
/** The least distance between two chevrons' blocks, in blocks. */
const SPACING = 1.8;
/** The dark rim around an arm, so it reads on its own colony too. */
const RIM: Rgb = [12, 14, 22];
const RIM_WIDTH = 1.9;
const RIM_ALPHA = 0.75;
/** How far the tip of an arm lightens towards white. */
const TIP_LIGHT = 0.6;
const WHITE: Rgb = [255, 255, 255];

/** What a chevron is drawn in: its dark rim first, then its body over it. */
type ChevronPass = 'rim' | 'body';
const CHEVRON_PASSES: readonly ChevronPass[] = ['rim', 'body'];

/**
 * Shows at each front which colony has the upper hand (see
 * {@link FrontTracker}): a glow in the winning colony's colour along the
 * front, and on it chevrons of that colour, rimmed dark, pointing the way
 * it pushes - from its bacteria into the losing ones. The clearer it wins,
 * the bigger and more opaque they are; a front that stands still shows
 * nothing.
 *
 * Colour says whose they are, the way they point says who advances - so
 * the fight reads without telling colours apart. The chevrons sway along
 * that way, unless the player asked for less motion. Drawn by both
 * painters as marks over the colonies, like the weapons' effects.
 */
export class FrontFx {
  /** The glow and chevrons of this frame - drawn over the colonies. */
  public readonly marks = new MarkLayer();
  private readonly tracker = new FrontTracker();
  /** Scratch: the fronts in view, strongest first. */
  private readonly inView: Front[] = [];

  public update(frame: FrontFrame): void {
    this.marks.clear();
    const blocks = frame.blockCounts ?? null;
    this.tracker.update(blocks, frame.deltaTimeSec);
    if (blocks == null) {
      return;
    }
    const limit = Math.min(
      MAX_FRONTS,
      Math.round(frame.particleBudget / BUDGET_PER_FRONT)
    );
    const fronts = this.frontsInView(blocks, frame.view).slice(0, limit);
    const size = blocks.cellSize;
    // The glow first, along every front, so the chevrons stand on it.
    for (const front of fronts) {
      const color = frame.colonies[front.winner]?.color;
      if (color != null) {
        this.marks.add(
          'glow',
          (front.bx + 0.5) * size,
          (front.by + 0.5) * size,
          GLOW_RADIUS * size,
          [color[0], color[1], color[2]],
          GLOW_ALPHA * front.intensity
        );
      }
    }
    // The rims of all chevrons under the arms of all: a rim never covers
    // a neighbour's arm.
    const chevrons = spaced(fronts);
    for (const pass of CHEVRON_PASSES) {
      for (const front of chevrons) {
        const color = frame.colonies[front.winner]?.color;
        if (color != null) {
          this.addChevron(pass, front, size, color, frame);
        }
      }
    }
  }

  /** The fronts whose block the view shows, strongest first. */
  private frontsInView(blocks: BlockCounts, view: Rect): Front[] {
    const fronts = this.inView;
    fronts.length = 0;
    const size = blocks.cellSize;
    this.tracker.forEach((front) => {
      const x = (front.bx + 0.5) * size;
      const y = (front.by + 0.5) * size;
      if (
        x >= view.x - size &&
        x <= view.x + view.width + size &&
        y >= view.y - size &&
        y <= view.y + view.height + size
      ) {
        fronts.push({ ...front });
      }
    });
    return fronts.sort((a, b) => b.intensity - a.intensity);
  }

  /**
   * One pass of a chevron at the front's block - its dark rim or its body:
   * two arms meeting at a tip ahead of the block's centre.
   */
  private addChevron(
    pass: ChevronPass,
    front: Front,
    size: number,
    color: readonly number[],
    frame: FrontFrame
  ): void {
    const { angle, intensity } = front;
    const sway = frame.reducedMotion
      ? 0
      : Math.sin(
          (frame.timeSec * SWAY_PER_SEC + hash(front.bx, front.by, 11)) *
            Math.PI *
            2
        ) * SWAY;
    const length =
      (ARM_LENGTH.faint + (ARM_LENGTH.clear - ARM_LENGTH.faint) * intensity) *
      size;
    // The tip sits ahead of the block's centre by half an arm, so the
    // chevron as a whole is centred on the block.
    const reach = length / 2 + sway * size;
    const tipX = (front.bx + 0.5) * size + Math.cos(angle) * reach;
    const tipY = (front.by + 0.5) * size + Math.sin(angle) * reach;
    const halfWidth = ARM_HALF_WIDTH * size;
    const alpha = 0.35 + 0.6 * intensity;
    const body: Rgb = [color[0], color[1], color[2]];
    for (const side of [-1, 1]) {
      // The arm points at the tip, from behind it and off to the side.
      const armAngle = angle + side * ARM_SPREAD;
      const centreX = tipX - Math.cos(armAngle) * (length / 2);
      const centreY = tipY - Math.sin(armAngle) * (length / 2);
      if (pass === 'rim') {
        const rim = this.marks.add(
          'ellipse',
          centreX,
          centreY,
          length / 2 + halfWidth * (RIM_WIDTH - 1),
          RIM,
          alpha * RIM_ALPHA
        );
        rim.angle = armAngle;
        rim.size = halfWidth * RIM_WIDTH;
      } else {
        const arm = this.marks.add(
          'ellipse',
          centreX,
          centreY,
          length / 2,
          body,
          alpha
        );
        arm.angle = armAngle;
        arm.size = halfWidth;
        const tip = mix(body, WHITE, TIP_LIGHT);
        arm.color2[0] = tip[0];
        arm.color2[1] = tip[1];
        arm.color2[2] = tip[2];
      }
    }
  }
}

/**
 * The fronts, strongest first, without those closer than {@link SPACING}
 * to a stronger one - so the chevrons along a front do not overlap.
 */
export function spaced<T extends Pick<Front, 'bx' | 'by'>>(fronts: T[]): T[] {
  let kept = 0;
  for (const front of fronts) {
    let free = true;
    for (let i = 0; i < kept && free; i++) {
      const dx = fronts[i].bx - front.bx;
      const dy = fronts[i].by - front.by;
      free = dx * dx + dy * dy >= SPACING * SPACING;
    }
    if (free) {
      fronts[kept++] = front;
    }
  }
  fronts.length = kept;
  return fronts;
}
