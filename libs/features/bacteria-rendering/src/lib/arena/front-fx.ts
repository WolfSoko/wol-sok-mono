import type { BlockCounts, Rect } from '@wolsok/feat-shared-bacteria-engine';
import { Rgb } from './arena-theme';
import { hash, mix } from './canvas-math';
import { Front, FrontTracker } from './fronts';
import { CHEVRON_SPREAD, MarkLayer } from './weapon-fx';

/**
 * How the fronts are drawn - the player's choice, `glow` unless they made
 * one:
 * - `glow`: a glow in the winner's colour along the front, and chevrons on
 *   it, their arms two ellipses;
 * - `chevrons`: the chevrons alone, calmer;
 * - `arrows`: the glow, with each chevron one crisp shape of its own.
 */
export type FrontLook = 'glow' | 'chevrons' | 'arrows';

/** The looks, in the order the settings offer them. */
export const FRONT_LOOKS: readonly FrontLook[] = ['glow', 'chevrons', 'arrows'];

/** The look the fronts have unless the player picked another. */
export const DEFAULT_FRONT_LOOK: FrontLook = 'glow';

/** True for a look this client knows - for a stored setting. */
export function isFrontLook(value: unknown): value is FrontLook {
  return FRONT_LOOKS.includes(value as FrontLook);
}

/** What a frame hands the fronts - see `ArenaFrame`. */
export interface FrontFrame {
  deltaTimeSec: number;
  timeSec: number;
  reducedMotion: boolean;
  view: Rect;
  /** The simulation's block counts, per colony in the order of `colonies`. */
  blockCounts?: BlockCounts | null;
  /** How the fronts are drawn - {@link DEFAULT_FRONT_LOOK} without. */
  frontLook?: FrontLook;
  /** Each colony's colour, RGBA. */
  colonies: readonly { color: readonly number[] }[];
  particleBudget: number;
}

/** The most fronts drawn at once, and the budget's share they take. */
const MAX_FRONTS = 48;
const BUDGET_PER_FRONT = 5;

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

/** Where a chevron stands and how it looks, in arena cells. */
interface Chevron {
  tipX: number;
  tipY: number;
  angle: number;
  /** Each arm's length. */
  length: number;
  halfWidth: number;
  alpha: number;
  body: Rgb;
  tip: Rgb;
}

/**
 * Shows at each front which colony has the upper hand (see
 * {@link FrontTracker}): chevrons in the winning colony's colour, rimmed
 * dark, pointing the way it pushes - from its bacteria into the losing
 * ones - and, in two of the looks, a glow of that colour along the front
 * (see {@link FrontLook}). The clearer it wins, the bigger and more opaque
 * they are; a front that stands still shows nothing.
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
  /** Scratch: the chevron being laid. */
  private readonly chevron: Chevron = {
    tipX: 0,
    tipY: 0,
    angle: 0,
    length: 0,
    halfWidth: 0,
    alpha: 0,
    body: [0, 0, 0],
    tip: [0, 0, 0],
  };

  public update(frame: FrontFrame): void {
    this.marks.clear();
    const blocks = frame.blockCounts ?? null;
    this.tracker.update(blocks, frame.deltaTimeSec);
    if (blocks == null) {
      return;
    }
    const look = frame.frontLook ?? DEFAULT_FRONT_LOOK;
    const limit = Math.min(
      MAX_FRONTS,
      Math.round(frame.particleBudget / BUDGET_PER_FRONT)
    );
    const fronts = this.frontsInView(blocks, frame.view).slice(0, limit);
    const size = blocks.cellSize;
    if (look !== 'chevrons') {
      // The glow first, along every front, so the chevrons stand on it.
      for (const front of fronts) {
        this.addGlow(front, size, frame);
      }
    }
    // The rims of all chevrons under the arms of all: a rim never covers
    // a neighbour's arm.
    const chevrons = spaced(fronts);
    for (const pass of CHEVRON_PASSES) {
      for (const front of chevrons) {
        const color = frame.colonies[front.winner]?.color;
        if (color == null) {
          continue;
        }
        const chevron = this.layChevron(front, size, color, frame);
        if (look === 'arrows') {
          this.addArrow(pass, chevron);
        } else {
          this.addArms(pass, chevron);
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

  /** The glow of the winner's colour around the front's block. */
  private addGlow(front: Front, size: number, frame: FrontFrame): void {
    const color = frame.colonies[front.winner]?.color;
    if (color == null) {
      return;
    }
    this.marks.add(
      'glow',
      (front.bx + 0.5) * size,
      (front.by + 0.5) * size,
      GLOW_RADIUS * size,
      [color[0], color[1], color[2]],
      GLOW_ALPHA * front.intensity
    );
  }

  /**
   * Lays the front's chevron: its tip ahead of the block's centre by half
   * an arm, so the chevron as a whole is centred on the block, swaying
   * along the way it points.
   */
  private layChevron(
    front: Front,
    size: number,
    color: readonly number[],
    frame: FrontFrame
  ): Chevron {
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
    const reach = length / 2 + sway * size;
    const chevron = this.chevron;
    chevron.tipX = (front.bx + 0.5) * size + Math.cos(angle) * reach;
    chevron.tipY = (front.by + 0.5) * size + Math.sin(angle) * reach;
    chevron.angle = angle;
    chevron.length = length;
    chevron.halfWidth = ARM_HALF_WIDTH * size;
    chevron.alpha = 0.35 + 0.6 * intensity;
    chevron.body = [color[0], color[1], color[2]];
    chevron.tip = mix(chevron.body, WHITE, TIP_LIGHT);
    return chevron;
  }

  /** One pass of a chevron as two ellipses, its arms. */
  private addArms(pass: ChevronPass, chevron: Chevron): void {
    const { tipX, tipY, angle, length, halfWidth, alpha } = chevron;
    for (const side of [-1, 1]) {
      // The arm points at the tip, from behind it and off to the side.
      const armAngle = angle + side * CHEVRON_SPREAD;
      const centreX = tipX - Math.cos(armAngle) * (length / 2);
      const centreY = tipY - Math.sin(armAngle) * (length / 2);
      const rim = pass === 'rim';
      const arm = this.marks.add(
        'ellipse',
        centreX,
        centreY,
        rim ? length / 2 + halfWidth * (RIM_WIDTH - 1) : length / 2,
        rim ? RIM : chevron.body,
        rim ? alpha * RIM_ALPHA : alpha
      );
      arm.angle = armAngle;
      arm.size = rim ? halfWidth * RIM_WIDTH : halfWidth;
      if (!rim) {
        setColor(arm.color2, chevron.tip);
      }
    }
  }

  /** One pass of a chevron as one shape, crisp at its tip. */
  private addArrow(pass: ChevronPass, chevron: Chevron): void {
    const { tipX, tipY, angle, length, halfWidth, alpha } = chevron;
    const rim = pass === 'rim';
    const arrow = this.marks.add(
      'chevron',
      tipX,
      tipY,
      rim ? length + halfWidth * (RIM_WIDTH - 1) : length,
      rim ? RIM : chevron.body,
      rim ? alpha * RIM_ALPHA : alpha
    );
    arrow.angle = angle;
    arrow.size = rim ? halfWidth * RIM_WIDTH : halfWidth;
    if (!rim) {
      setColor(arrow.color2, chevron.tip);
    }
  }
}

/** Copies a colour into a mark's. */
function setColor(target: [number, number, number], color: Rgb): void {
  target[0] = color[0];
  target[1] = color[1];
  target[2] = color[2];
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
