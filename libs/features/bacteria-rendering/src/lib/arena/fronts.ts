import type { BlockCounts } from '@wolsok/feat-shared-bacteria-engine';
import {
  clamp,
  TICK_SEC,
  TICKS_PER_SEC,
} from '@wolsok/feat-shared-bacteria-engine';
import { smoothstep } from './canvas-math';

/**
 * Bacteria of a colony a block's neighbourhood needs before the colony
 * counts as fighting there - a few strays are no front.
 */
export const MIN_PRESENT = 4;

/**
 * Seconds of match time the quick and the slow average of a colony's share
 * follow it in - the same at every replay speed.
 */
const FAST_SEC = 0.25;
const SLOW_SEC = 1.2;

/**
 * How far the quick average of the leading colony's share has run ahead of
 * the trailing one's, both against their slow averages, before a front
 * shows - and where it shows at full strength.
 */
const LEAD_MIN = 0.025;
const LEAD_FULL = 0.16;

/**
 * Time constants, in seconds on the display's clock, of a front showing,
 * fading once its lead is gone, fading for a flip (gone in about three of
 * them) and turning its chevron the way the fight goes.
 */
const RISE_SEC = 0.15;
const FADE_SEC = 0.45;
const FLIP_SEC = 0.1;
const TURN_SEC = 0.15;

/** Below this a front is gone - and a flipped one may change sides. */
export const SHOWN = 0.05;

/**
 * The tick gap between two block counts from which the war jumped rather
 * than played on: the fronts start over. A replay at its fastest reads the
 * counts about 24 ticks apart, so this leaves half a second of a stalled
 * frame at 4x. A replay hands the fronts no counts at all while it seeks.
 */
const JUMP_TICKS = 2 * TICKS_PER_SEC;

/**
 * How far apart, in blocks, the two colonies' centres in a neighbourhood
 * must be for the way from one to the other to count - closer, they are
 * mixed and no way is known.
 */
const MIN_WAY = 0.1;

/** The offsets of a block's neighbourhood: itself and the eight around. */
const NEIGHBOUR_DX = [-1, 0, 1, -1, 0, 1, -1, 0, 1];
const NEIGHBOUR_DY = [-1, -1, -1, 0, 0, 0, 1, 1, 1];
const NEIGHBOURHOOD = NEIGHBOUR_DX.length;

/** What a front shows where it is drawn - see {@link FrontTracker}. */
export interface Front {
  /** The block, in blocks. */
  bx: number;
  by: number;
  /** The colony gaining ground here: its index in the block counts. */
  winner: number;
  /** How clearly it gains, 0 to 1. */
  intensity: number;
  /** The way it pushes, from its own bacteria towards the losing ones. */
  angle: number;
}

/**
 * Where colonies fight and who is winning there, from the simulation's
 * block counts: the arena cut into blocks of cells, the bacteria of each
 * colony in each block.
 *
 * A block is a front where two colonies or more have at least
 * {@link MIN_PRESENT} bacteria in it and the blocks around it, and the two
 * that fight it out both have bacteria in the block itself. Who wins there
 * is who gains ground: each colony's share of the block's bacteria,
 * averaged quickly and slowly - the quick average above the slow one means
 * the share rises. Of the colonies fighting there, the one whose share
 * rises the most against the one whose share falls the most has the upper
 * hand; the further apart they are, the clearer the front shows. A fight
 * that stands still shows nothing, and a front that turns fades out and
 * comes back in the other colony's colour. A winner shows only once the
 * way it pushes is known, so a chevron never points into its own colony.
 *
 * It reads only what every simulation reports - the CPU's, the GPU's and a
 * replay's - and changes nothing of the war.
 */
export class FrontTracker {
  private blocksX = 0;
  private blocksY = 0;
  private colonies = 0;
  /** Per block and colony, the quick and the slow average of its share. */
  private fast = new Float32Array(0);
  private slow = new Float32Array(0);
  /** Per block: the winner the last counts named (-1: none), and how clearly. */
  private target = new Int8Array(0);
  private strength = new Float32Array(0);
  private aim = new Float32Array(0);
  /** Per block, the winner `aim` was taken for (-1: none yet). */
  private aimWinner = new Int8Array(0);
  /** Per block, its neighbourhood's blocks: -1 beyond the arena's edge. */
  private neighbourhood = new Int32Array(0);
  /** Per block, what is shown: the winner (-1: none), how clearly, which way. */
  private shownWinner = new Int8Array(0);
  private shown = new Float32Array(0);
  private shownAngle = new Float32Array(0);
  /** The tick of the counts last read, null before the first. */
  private lastTick: number | null = null;
  /** Scratch: the centre {@link centreOf} found last. */
  private centreX = 0;
  private centreY = 0;
  /** Scratch: each colony's bacteria in a block's neighbourhood. */
  private near = new Float64Array(0);

  /**
   * Takes the frame's block counts, `deltaSec` of the display's clock after
   * the last frame - null where the simulation has not reported yet. Counts
   * of a tick read already are no news; counts a jump away (see
   * {@link JUMP_TICKS}) or of an earlier tick start the fronts over.
   */
  public update(blocks: BlockCounts | null, deltaSec: number): void {
    if (blocks != null && blocks.tick !== this.lastTick) {
      const gapTicks = blocks.tick - (this.lastTick ?? blocks.tick);
      if (gapTicks < 0 || gapTicks >= JUMP_TICKS) {
        this.reset();
      }
      this.resize(blocks);
      // A fresh start reads its counts as they stand: no time has passed.
      const gapSec = this.lastTick == null ? 0 : gapTicks * TICK_SEC;
      this.lastTick = blocks.tick;
      this.read(blocks, gapSec);
    }
    this.ease(deltaSec);
  }

  /** Starts over, as for another match: nothing shows, nothing is known. */
  public reset(): void {
    this.blocksX = 0;
    this.blocksY = 0;
    this.colonies = 0;
    this.shown = new Float32Array(0);
    this.lastTick = null;
  }

  /** Calls `visit` with every front that shows now. */
  public forEach(visit: (front: Front) => void): void {
    const front: Front = { bx: 0, by: 0, winner: 0, intensity: 0, angle: 0 };
    for (let block = 0; block < this.shown.length; block++) {
      const intensity = this.shown[block];
      if (intensity < SHOWN || this.shownWinner[block] < 0) {
        continue;
      }
      front.bx = block % this.blocksX;
      front.by = Math.floor(block / this.blocksX);
      front.winner = this.shownWinner[block];
      front.intensity = intensity;
      front.angle = this.shownAngle[block];
      visit(front);
    }
  }

  /** Lays out the arrays afresh for another arena or other colonies. */
  private resize({ blocksX, blocksY, counts }: BlockCounts): void {
    if (
      blocksX === this.blocksX &&
      blocksY === this.blocksY &&
      counts.length === this.colonies
    ) {
      return;
    }
    this.blocksX = blocksX;
    this.blocksY = blocksY;
    this.colonies = counts.length;
    const blocks = blocksX * blocksY;
    this.fast = new Float32Array(blocks * counts.length);
    this.slow = new Float32Array(blocks * counts.length);
    this.target = new Int8Array(blocks).fill(-1);
    this.strength = new Float32Array(blocks);
    this.aim = new Float32Array(blocks);
    this.aimWinner = new Int8Array(blocks).fill(-1);
    this.neighbourhood = neighbourhoodOf(blocksX, blocksY);
    this.shownWinner = new Int8Array(blocks).fill(-1);
    this.shown = new Float32Array(blocks);
    this.shownAngle = new Float32Array(blocks);
    this.near = new Float64Array(counts.length);
  }

  /** Reads new counts, `gapSec` of match time after the last ones. */
  private read(blocks: BlockCounts, gapSec: number): void {
    const fastStep = 1 - Math.exp(-gapSec / FAST_SEC);
    const slowStep = 1 - Math.exp(-gapSec / SLOW_SEC);
    for (let block = 0; block < this.blocksX * this.blocksY; block++) {
      if (this.countNear(blocks, block) < 2) {
        this.settle(blocks, block);
      } else {
        this.judge(blocks, block, fastStep, slowStep);
      }
    }
  }

  /**
   * Fills `near` with each colony's bacteria in the block's neighbourhood
   * and returns how many colonies have enough there to fight.
   */
  private countNear(blocks: BlockCounts, block: number): number {
    const { near } = this;
    let fighting = 0;
    for (let colony = 0; colony < this.colonies; colony++) {
      const counts = blocks.counts[colony];
      let sum = 0;
      for (let i = 0; i < NEIGHBOURHOOD; i++) {
        const neighbour = this.neighbourhood[block * NEIGHBOURHOOD + i];
        if (neighbour >= 0) {
          sum += counts[neighbour];
        }
      }
      near[colony] = sum;
      if (sum >= MIN_PRESENT) {
        fighting++;
      }
    }
    return fighting;
  }

  /** A block where nobody fights: its averages rest where its shares are. */
  private settle(blocks: BlockCounts, block: number): void {
    const { colonies } = this;
    const total = blockTotal(blocks, block);
    for (let colony = 0; colony < colonies; colony++) {
      const share = total > 0 ? blocks.counts[colony][block] / total : 0;
      this.fast[block * colonies + colony] = share;
      this.slow[block * colonies + colony] = share;
    }
    this.forget(block);
  }

  /**
   * No colony wins the block now: what shows fades, and a fight that comes
   * back later finds its way afresh.
   */
  private forget(block: number): void {
    this.target[block] = -1;
    this.aimWinner[block] = -1;
  }

  /** A block where colonies fight: who gains ground, how clearly, which way. */
  private judge(
    blocks: BlockCounts,
    block: number,
    fastStep: number,
    slowStep: number
  ): void {
    const { near, colonies, fast, slow } = this;
    // The shares of the block itself: the front crosses it within moments,
    // where the neighbourhood's would take three times as long to turn.
    const total = blockTotal(blocks, block);
    let winner = -1;
    let loser = -1;
    let most = -Infinity;
    let least = Infinity;
    const fresh = this.averagesEmpty(block);
    for (let colony = 0; colony < colonies; colony++) {
      const at = block * colonies + colony;
      const share = total > 0 ? blocks.counts[colony][block] / total : 0;
      if (fresh) {
        fast[at] = share;
        slow[at] = share;
      } else {
        fast[at] += (share - fast[at]) * fastStep;
        slow[at] += (share - slow[at]) * slowStep;
      }
      if (near[colony] < MIN_PRESENT || blocks.counts[colony][block] === 0) {
        // Strays fight no one, and nor does a colony beside the block: the
        // winner and the loser are among those that meet in it.
        continue;
      }
      const momentum = fast[at] - slow[at];
      if (momentum > most) {
        most = momentum;
        winner = colony;
      }
      if (momentum < least) {
        least = momentum;
        loser = colony;
      }
    }
    const lead = most - least;
    if (winner < 0 || loser < 0 || winner === loser || lead < LEAD_MIN) {
      this.forget(block);
      return;
    }
    this.strength[block] = smoothstep(LEAD_MIN, LEAD_FULL, lead);
    const way = this.wayFrom(blocks, block, winner, loser);
    if (way != null) {
      this.aim[block] = way;
      this.aimWinner[block] = winner;
    }
    // A winner whose way is not known yet shows as no winner.
    this.target[block] = this.aimWinner[block] === winner ? winner : -1;
  }

  /** True for a block whose averages hold nothing yet. */
  private averagesEmpty(block: number): boolean {
    const { colonies, slow } = this;
    let sum = 0;
    for (let colony = 0; colony < colonies; colony++) {
      sum += slow[block * colonies + colony];
    }
    return sum === 0;
  }

  /**
   * The way from the winner's bacteria in the block's neighbourhood to the
   * loser's, as an angle - null where they are too mixed to tell.
   */
  private wayFrom(
    blocks: BlockCounts,
    block: number,
    winner: number,
    loser: number
  ): number | null {
    if (!this.centreOf(blocks.counts[winner], block)) {
      return null;
    }
    const fromX = this.centreX;
    const fromY = this.centreY;
    if (!this.centreOf(blocks.counts[loser], block)) {
      return null;
    }
    const dx = this.centreX - fromX;
    const dy = this.centreY - fromY;
    if (dx * dx + dy * dy < MIN_WAY * MIN_WAY) {
      return null;
    }
    return Math.atan2(dy, dx);
  }

  /**
   * Puts a colony's centre in the block's neighbourhood, in blocks from
   * it, into {@link centreX} and {@link centreY} - false where the colony
   * has no bacteria there.
   */
  private centreOf(counts: Uint32Array, block: number): boolean {
    let sum = 0;
    let x = 0;
    let y = 0;
    for (let i = 0; i < NEIGHBOURHOOD; i++) {
      const neighbour = this.neighbourhood[block * NEIGHBOURHOOD + i];
      if (neighbour < 0) {
        continue;
      }
      const n = counts[neighbour];
      sum += n;
      x += n * NEIGHBOUR_DX[i];
      y += n * NEIGHBOUR_DY[i];
    }
    if (sum === 0) {
      return false;
    }
    this.centreX = x / sum;
    this.centreY = y / sum;
    return true;
  }

  /** Moves what is shown towards what the counts said, `deltaSec` on. */
  private ease(deltaSec: number): void {
    const rise = 1 - Math.exp(-deltaSec / RISE_SEC);
    const fade = 1 - Math.exp(-deltaSec / FADE_SEC);
    const flip = 1 - Math.exp(-deltaSec / FLIP_SEC);
    const turn = 1 - Math.exp(-deltaSec / TURN_SEC);
    for (let block = 0; block < this.shown.length; block++) {
      const target = this.target[block];
      const shownWinner = this.shownWinner[block];
      if (target >= 0 && shownWinner >= 0 && target !== shownWinner) {
        // The fight turned: fade the old winner out before the new one shows.
        this.shown[block] -= this.shown[block] * flip;
        if (this.shown[block] < SHOWN) {
          this.shownWinner[block] = target;
          this.shownAngle[block] = this.aim[block];
        }
        continue;
      }
      if (target >= 0 && shownWinner < 0) {
        this.shownWinner[block] = target;
        this.shownAngle[block] = this.aim[block];
      }
      const goal = target >= 0 ? this.strength[block] : 0;
      const step = goal > this.shown[block] ? rise : fade;
      this.shown[block] = clamp(
        this.shown[block] + (goal - this.shown[block]) * step,
        0,
        1
      );
      if (target >= 0) {
        this.shownAngle[block] = turnTowards(
          this.shownAngle[block],
          this.aim[block],
          turn
        );
      } else if (this.shown[block] < SHOWN) {
        this.shownWinner[block] = -1;
      }
    }
  }
}

/**
 * Each block's neighbourhood, {@link NEIGHBOURHOOD} entries per block in
 * the order of the offsets: the neighbour's block, -1 beyond the edge.
 */
function neighbourhoodOf(
  blocksX: number,
  blocksY: number
): Int32Array<ArrayBuffer> {
  const neighbourhood = new Int32Array(blocksX * blocksY * NEIGHBOURHOOD);
  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      for (let i = 0; i < NEIGHBOURHOOD; i++) {
        const x = bx + NEIGHBOUR_DX[i];
        const y = by + NEIGHBOUR_DY[i];
        const inside = x >= 0 && x < blocksX && y >= 0 && y < blocksY;
        neighbourhood[(by * blocksX + bx) * NEIGHBOURHOOD + i] = inside
          ? y * blocksX + x
          : -1;
      }
    }
  }
  return neighbourhood;
}

/** All bacteria in a block, of every colony. */
function blockTotal(blocks: BlockCounts, block: number): number {
  let total = 0;
  for (const counts of blocks.counts) {
    total += counts[block];
  }
  return total;
}

/** The angle `t` of the shorter way from `from` to `to`. */
export function turnTowards(from: number, to: number, t: number): number {
  let delta = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) {
    delta -= Math.PI * 2;
  } else if (delta < -Math.PI) {
    delta += Math.PI * 2;
  }
  return from + delta * t;
}
