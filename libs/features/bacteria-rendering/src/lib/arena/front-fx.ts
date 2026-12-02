import type {
  BlockCounts,
  Rect,
  ScreenResolution,
} from '@wolsok/feat-shared-bacteria-engine';
import { Rgb } from './arena-theme';
import { hash, lerp, mixInto, smoothstep } from './canvas-math';
import { Front, FrontTracker, SHOWN } from './fronts';
import { WHITE } from './look-shading';
import { CHEVRON_SPREAD, copyColor, MarkLayer, WeaponMark } from './weapon-fx';

/**
 * How the fronts are drawn - the player's choice, `surge` unless they made
 * one:
 * - `glow`: a glow in the winner's colour along the front, and chevrons on
 *   it, their arms two ellipses;
 * - `chevrons`: the chevrons alone, calmer;
 * - `sharp`: the glow, with each chevron one crisp shape of its own (the
 *   `chevron` mark);
 * - `surge`: the glow, and on it the winner surging forward - crests
 *   rolling into the loser and breaking into sparks (the `surge` mark).
 */
export type FrontLook = 'surge' | 'glow' | 'chevrons' | 'sharp';

/** The looks, in the order the settings offer them. */
export const FRONT_LOOKS: readonly FrontLook[] = [
  'surge',
  'glow',
  'chevrons',
  'sharp',
];

/** The look the fronts have unless the player picked another. */
export const DEFAULT_FRONT_LOOK: FrontLook = 'surge';

/** True for a look this client knows - for a stored setting. */
export function isFrontLook(value: unknown): value is FrontLook {
  return FRONT_LOOKS.includes(value as FrontLook);
}

/** Where the block counts of a frame come from - a simulation. */
export interface BlockSource {
  /** The bacteria of each colony per block, null before the first report. */
  blockCounts(): BlockCounts | null;
}

/** What a frame hands the fronts - see `ArenaFrame`. */
export interface FrontFrame {
  deltaTimeSec: number;
  timeSec: number;
  reducedMotion: boolean;
  view: Rect;
  /**
   * The simulation's block counts, per colony in the order of `colonies`.
   * The same object for a whole match: another one is another war, and the
   * fronts start over - a source made afresh each frame would show none.
   */
  blockSource?: BlockSource | null;
  /** How the fronts are drawn - {@link DEFAULT_FRONT_LOOK} without. */
  frontLook?: FrontLook;
  /**
   * True where the war jumped instead of playing on - a replay seeking or
   * starting over: the fronts start over too, or the jump reads as a fight.
   */
  warJumped?: boolean;
  /** Each colony's colour, RGBA. */
  colonies: readonly { color: readonly number[] }[];
  /** How many fronts may show at once - {@link frontBudget}'s medium without. */
  frontBudget?: number;
}

/**
 * How many fronts a frame may draw on a screen of that resolution: as many
 * as the canvas has pixels for - the same with reduced motion, since the
 * fronts carry information, not just motion.
 */
export function frontBudget(screen: ScreenResolution): number {
  return FRONT_BUDGETS[screen] ?? FRONT_BUDGETS.medium;
}

const FRONT_BUDGETS: Record<ScreenResolution, number> = {
  low: 18,
  medium: 34,
  high: 48,
  'full-hd': 48,
};

/**
 * Seconds between two reads of the block counts - as often as the minimap
 * reads them, since the CPU simulation counts its bacteria into blocks for
 * every read in a new tick. The fronts' averages take the gaps in stride.
 */
const READ_SEC = 0.1;

/** A chevron's arm, in blocks: its length at the faintest and the clearest front. */
const ARM_LENGTH = { faint: 0.6, clear: 1.05 };
/** Half an arm's width, in blocks. */
const ARM_HALF_WIDTH = 0.11;
/** A chevron's opacity at the faintest and the clearest front. */
const CHEVRON_ALPHA = { faint: 0.35, clear: 0.95 };
/**
 * Below this strength a chevron fades out with its front, down to nothing
 * at {@link SHOWN}, where the front stops showing - rather than vanish at
 * its faintest opacity.
 */
const CHEVRON_FADE_BELOW = 0.3;
/** How far a chevron sways forward and back, in blocks, and how fast. */
const SWAY = 0.14;
const SWAY_PER_SEC = 1.3;
/** Salt of the hash that sets each block's chevron apart in its sway. */
const SWAY_SALT = 11;
/** The glow along a front: its radius in blocks, its opacity at full strength. */
const GLOW_RADIUS = 1.1;
const GLOW_ALPHA = 0.55;
/**
 * A surge's radius, in blocks, at the faintest and the clearest front -
 * the clearer the colony wins, the bigger its surge - and how far ahead of
 * its block it sits.
 */
const SURGE_RADIUS = { faint: 0.9, clear: 2.1 };
const SURGE_AHEAD = 0.3;
/** A surge's opacity at the faintest and the clearest front. */
const SURGE_ALPHA = { faint: 0.55, clear: 1 };

/** The least distance between two chevrons' blocks, in blocks. */
const SPACING = 1.8;
/** How far the tip of an arm or a surge's breaking crest lightens towards white. */
const TIP_LIGHT = 0.6;
/** The two arms of a chevron, either side of the way it points. */
const SIDES = [-1, 1] as const;

/**
 * What a chevron is drawn in: its dark rim first, so it reads on its own
 * colony too, then its body over it - in the winner's colour, lightening
 * towards the tip.
 */
interface ChevronPass {
  /** null for the winner's colour. */
  color: Rgb | null;
  /** The pass's width against the body's. */
  width: number;
  /** The pass's opacity against the body's. */
  alpha: number;
}
const RIM: ChevronPass = { color: [12, 14, 22], width: 1.9, alpha: 0.75 };
const BODY: ChevronPass = { color: null, width: 1, alpha: 1 };
const CHEVRON_PASSES = [RIM, BODY] as const;

/** Where a chevron stands and how it looks, in arena cells. */
interface Chevron {
  tipX: number;
  tipY: number;
  angle: number;
  /** Each arm's length. */
  length: number;
  halfWidth: number;
  alpha: number;
  body: [number, number, number];
  tip: [number, number, number];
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
 * that way, unless the player asked for less motion; the fronts are no
 * fewer for it, since they carry information. Drawn by both painters as
 * marks over the colonies, like the weapons' effects. A frame allocates
 * nothing once the pools have grown.
 */
export class FrontFx {
  /** The glow and chevrons of this frame - drawn over the colonies. */
  public readonly marks = new MarkLayer();
  private readonly tracker = new FrontTracker();
  /** The block counts last read, where from, and the seconds since. */
  private blocks: BlockCounts | null = null;
  private source: BlockSource | null = null;
  private sinceRead = Infinity;
  /** The fronts in view this frame, strongest first, from {@link pool}. */
  private readonly fronts: Front[] = [];
  /** The fronts' objects, kept from frame to frame. */
  private readonly pool: Front[] = [];
  /** The chevron being laid. */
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
    const source = frame.blockSource ?? null;
    if (frame.warJumped || source !== this.source) {
      // A jump, or another war - a new match: what was seen is no fight.
      this.startOver(source);
      if (frame.warJumped) {
        // Nothing is read while the war jumps: the next frame reads at once.
        return;
      }
    }
    this.sinceRead += frame.deltaTimeSec;
    if (this.sinceRead >= READ_SEC) {
      this.blocks = source?.blockCounts() ?? null;
      this.sinceRead = 0;
    }
    const blocks = this.blocks;
    this.tracker.update(blocks, frame.deltaTimeSec);
    if (blocks == null) {
      return;
    }
    const look = frame.frontLook ?? DEFAULT_FRONT_LOOK;
    const inView = this.collectInView(
      blocks,
      frame.view,
      frame.frontBudget ?? FRONT_BUDGETS.medium
    );
    const size = blocks.cellSize;
    if (look !== 'chevrons') {
      // The glow first, along every front, so the chevrons stand on it.
      for (let i = 0; i < inView; i++) {
        this.addGlow(this.fronts[i], size, frame);
      }
    }
    const spacedCount = spaceOut(this.fronts, inView);
    if (look === 'surge') {
      for (let i = 0; i < spacedCount; i++) {
        this.addSurge(this.fronts[i], size, frame);
      }
      return;
    }
    // The rims of all chevrons under the bodies of all: a rim never covers
    // a neighbour's arm.
    for (const pass of CHEVRON_PASSES) {
      for (let i = 0; i < spacedCount; i++) {
        const front = this.fronts[i];
        const color = winnerColor(front, frame);
        if (color == null) {
          continue;
        }
        const chevron = this.layChevron(front, size, color, frame);
        if (look === 'sharp') {
          this.addSharp(pass, chevron);
        } else {
          this.addArms(pass, chevron);
        }
      }
    }
  }

  /** Forgets every front: the next frame reads its counts at once. */
  private startOver(source: BlockSource | null): void {
    this.tracker.reset();
    this.source = source;
    this.blocks = null;
    this.sinceRead = Infinity;
  }

  /**
   * Gathers the fronts whose block the view shows into {@link fronts},
   * strongest first, and returns how many of them are drawn: the strongest,
   * up to `limit`.
   */
  private collectInView(
    blocks: BlockCounts,
    view: Rect,
    limit: number
  ): number {
    const size = blocks.cellSize;
    const { fronts, pool } = this;
    fronts.length = 0;
    this.tracker.forEach((front) => {
      const x = blockCentre(front.bx, size);
      const y = blockCentre(front.by, size);
      if (
        x < view.x - size ||
        x > view.x + view.width + size ||
        y < view.y - size ||
        y > view.y + view.height + size
      ) {
        return;
      }
      const kept = pool[fronts.length] ?? { ...front };
      pool[fronts.length] = kept;
      fronts.push(Object.assign(kept, front));
    });
    fronts.sort(strongestFirst);
    return Math.min(fronts.length, limit);
  }

  /** The glow of the winner's colour around the front's block. */
  private addGlow(front: Front, size: number, frame: FrontFrame): void {
    const color = winnerColor(front, frame);
    if (color == null) {
      return;
    }
    this.marks.add(
      'glow',
      blockCentre(front.bx, size),
      blockCentre(front.by, size),
      GLOW_RADIUS * size,
      color,
      GLOW_ALPHA * front.intensity
    );
  }

  /**
   * The winner surging forward at the front's block: one `surge` mark a
   * little ahead of it, its clock set apart from its neighbours' so the
   * crests along a front do not roll in step - and stopped with reduced
   * motion, where its bowed crests still show the way.
   */
  private addSurge(front: Front, size: number, frame: FrontFrame): void {
    const color = winnerColor(front, frame);
    if (color == null) {
      return;
    }
    const { angle, intensity } = front;
    const surge = this.marks.add(
      'surge',
      blockCentre(front.bx, size) + Math.cos(angle) * SURGE_AHEAD * size,
      blockCentre(front.by, size) + Math.sin(angle) * SURGE_AHEAD * size,
      lerp(SURGE_RADIUS.faint, SURGE_RADIUS.clear, intensity) * size,
      color,
      lerp(SURGE_ALPHA.faint, SURGE_ALPHA.clear, intensity) * fadeOut(intensity)
    );
    surge.angle = angle;
    mixInto(surge.color2, color, WHITE, TIP_LIGHT);
    surge.timeSec = frame.reducedMotion
      ? 0
      : frame.timeSec + hash(front.bx, front.by, SWAY_SALT);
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
          (frame.timeSec * SWAY_PER_SEC + hash(front.bx, front.by, SWAY_SALT)) *
            Math.PI *
            2
        ) * SWAY;
    const length = lerp(ARM_LENGTH.faint, ARM_LENGTH.clear, intensity) * size;
    const reach = length / 2 + sway * size;
    const chevron = this.chevron;
    chevron.tipX = blockCentre(front.bx, size) + Math.cos(angle) * reach;
    chevron.tipY = blockCentre(front.by, size) + Math.sin(angle) * reach;
    chevron.angle = angle;
    chevron.length = length;
    chevron.halfWidth = ARM_HALF_WIDTH * size;
    chevron.alpha =
      lerp(CHEVRON_ALPHA.faint, CHEVRON_ALPHA.clear, intensity) *
      fadeOut(intensity);
    copyColor(chevron.body, color);
    mixInto(chevron.tip, color, WHITE, TIP_LIGHT);
    return chevron;
  }

  /** One pass of a chevron as two ellipses, its arms. */
  private addArms(pass: ChevronPass, chevron: Chevron): void {
    const { tipX, tipY, angle, length } = chevron;
    for (const side of SIDES) {
      // The arm points at the tip, from behind it and off to the side.
      const armAngle = angle + side * CHEVRON_SPREAD;
      const arm = this.addPass(
        'ellipse',
        pass,
        chevron,
        tipX - Math.cos(armAngle) * (length / 2),
        tipY - Math.sin(armAngle) * (length / 2),
        length / 2
      );
      arm.angle = armAngle;
    }
  }

  /** One pass of a chevron as one shape, crisp at its tip. */
  private addSharp(pass: ChevronPass, chevron: Chevron): void {
    const shape = this.addPass(
      'chevron',
      pass,
      chevron,
      chevron.tipX,
      chevron.tipY,
      chevron.length
    );
    shape.angle = chevron.angle;
  }

  /**
   * A mark of a chevron in a pass: the rim reaches as far beyond the body's
   * length as it is wider, so it closes around the arms' ends.
   */
  private addPass(
    kind: 'ellipse' | 'chevron',
    pass: ChevronPass,
    chevron: Chevron,
    x: number,
    y: number,
    length: number
  ): WeaponMark {
    const { halfWidth } = chevron;
    const mark = this.marks.add(
      kind,
      x,
      y,
      length + halfWidth * (pass.width - 1),
      pass.color ?? chevron.body,
      chevron.alpha * pass.alpha
    );
    mark.size = halfWidth * pass.width;
    if (pass.color == null) {
      copyColor(mark.color2, chevron.tip);
    }
    return mark;
  }
}

/** Orders fronts strongest first. */
function strongestFirst(a: Front, b: Front): number {
  return b.intensity - a.intensity;
}

/** A block's centre along one axis, in arena cells. */
function blockCentre(block: number, size: number): number {
  return (block + 0.5) * size;
}

/** The winning colony's colour at a front, null where it has none. */
function winnerColor(
  front: Front,
  frame: FrontFrame
): readonly number[] | null {
  return frame.colonies[front.winner]?.color ?? null;
}

/**
 * How much of a mark shows at a front of this strength: all of it from
 * {@link CHEVRON_FADE_BELOW} up, fading to nothing at {@link SHOWN}, where
 * the front stops showing - so no mark vanishes at its faintest opacity.
 */
function fadeOut(intensity: number): number {
  return smoothstep(SHOWN, CHEVRON_FADE_BELOW, intensity);
}

/**
 * Moves the first `count` fronts, strongest first, so that those not
 * closer than {@link SPACING} to a stronger kept one come first, and
 * returns how many those are - so the chevrons along a front do not
 * overlap. The rest keep their places behind them.
 */
export function spaceOut(fronts: Front[], count: number): number {
  let kept = 0;
  for (let i = 0; i < count; i++) {
    const front = fronts[i];
    let free = true;
    for (let j = 0; j < kept && free; j++) {
      const dx = fronts[j].bx - front.bx;
      const dy = fronts[j].by - front.by;
      free = dx * dx + dy * dy >= SPACING * SPACING;
    }
    if (free) {
      fronts[i] = fronts[kept];
      fronts[kept++] = front;
    }
  }
  return kept;
}
