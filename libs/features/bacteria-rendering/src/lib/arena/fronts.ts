import type { BlockCounts } from '@wolsok/feat-shared-bacteria-engine';
import { clamp } from '@wolsok/feat-shared-bacteria-engine';
import { smoothstep } from './canvas-math';

/**
 * Bacteria of a colony a block's neighbourhood needs before the colony
 * counts as fighting there - a few strays are no front.
 */
export const MIN_PRESENT = 4;

/** Seconds the quick and the slow average of a colony's share follow it in. */
const FAST_SEC = 0.25;
const SLOW_SEC = 1.2;

/**
 * How far the quick average of the leading colony's share has run ahead of
 * the trailing one's, both against their slow averages, before a front
 * shows - and where it shows at full strength.
 */
export const LEAD_MIN = 0.025;
export const LEAD_FULL = 0.16;

/** Seconds a front takes to show, to fade, and to fade for a flip. */
const RISE_SEC = 0.15;
const FADE_SEC = 0.45;
const FLIP_SEC = 0.1;

/** Below this a front is gone - and a flipped one may change sides. */
export const SHOWN = 0.05;

/** The longest a gap between two block counts is taken as, in seconds. */
const MAX_GAP_SEC = 0.5;

/** The offsets of a block's neighbourhood: itself and the eight around. */
const NEIGHBOURS = [-1, 0, 1];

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
 * A block is a front where two colonies or more have bacteria in it and
 * the blocks around it. Who wins there is who gains ground: each colony's
 * share of the bacteria there, averaged quickly and slowly - the quick
 * average above the slow one means the share rises. The colony whose share
 * rises the most against the one whose share falls the most has the upper
 * hand; the further apart they are, the clearer the front shows. A fight
 * that stands still shows nothing, and a front that turns fades out and
 * comes back in the other colony's colour.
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
  /** Per block, what is shown: the winner (-1: none), how clearly, which way. */
  private shownWinner = new Int8Array(0);
  private shown = new Float32Array(0);
  private shownAngle = new Float32Array(0);
  /** The counts last read - the next differ once the war moved on. */
  private lastCounts: readonly Uint32Array[] | null = null;
  /** Seconds since the counts last changed. */
  private sinceCounts = 0;
  /** Scratch: each colony's bacteria in a block's neighbourhood. */
  private near = new Float64Array(0);

  /**
   * Takes the frame's block counts, `deltaSec` after the last frame - null
   * where the simulation has not reported yet.
   */
  public update(blocks: BlockCounts | null, deltaSec: number): void {
    this.sinceCounts += deltaSec;
    if (blocks != null && blocks.counts !== this.lastCounts) {
      this.resize(blocks);
      const gapSec = Math.min(MAX_GAP_SEC, this.sinceCounts);
      this.lastCounts = blocks.counts;
      this.sinceCounts = 0;
      this.read(blocks, gapSec);
    }
    this.ease(Math.min(MAX_GAP_SEC, deltaSec));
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
    this.shownWinner = new Int8Array(blocks).fill(-1);
    this.shown = new Float32Array(blocks);
    this.shownAngle = new Float32Array(blocks);
    this.near = new Float64Array(counts.length);
    // The first counts start every average where they are.
    this.lastCounts = null;
  }

  /** Reads new counts, `gapSec` after the last ones. */
  private read(blocks: BlockCounts, gapSec: number): void {
    const fastStep = 1 - Math.exp(-gapSec / FAST_SEC);
    const slowStep = 1 - Math.exp(-gapSec / SLOW_SEC);
    const { blocksX, blocksY } = this;
    for (let by = 0; by < blocksY; by++) {
      for (let bx = 0; bx < blocksX; bx++) {
        const block = by * blocksX + bx;
        const fighting = this.countNear(blocks, bx, by);
        if (fighting < 2) {
          this.settle(blocks, block);
          continue;
        }
        this.judge(blocks, block, bx, by, fastStep, slowStep);
      }
    }
  }

  /**
   * Fills `near` with each colony's bacteria in the block's neighbourhood
   * and returns how many colonies have enough there to fight.
   */
  private countNear(blocks: BlockCounts, bx: number, by: number): number {
    const { blocksX, blocksY, near } = this;
    let fighting = 0;
    for (let colony = 0; colony < this.colonies; colony++) {
      const counts = blocks.counts[colony];
      let sum = 0;
      for (const dy of NEIGHBOURS) {
        const y = by + dy;
        if (y < 0 || y >= blocksY) {
          continue;
        }
        for (const dx of NEIGHBOURS) {
          const x = bx + dx;
          if (x >= 0 && x < blocksX) {
            sum += counts[y * blocksX + x];
          }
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
    this.target[block] = -1;
    this.strength[block] = 0;
  }

  /** A block where colonies fight: who gains ground, how clearly, which way. */
  private judge(
    blocks: BlockCounts,
    block: number,
    bx: number,
    by: number,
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
    const fresh = this.lastSeenFresh(block);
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
      if (near[colony] < MIN_PRESENT && slow[at] < 0.01) {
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
    if (
      winner < 0 ||
      loser < 0 ||
      winner === loser ||
      lead < LEAD_MIN ||
      !this.meetIn(blocks, block, winner, loser)
    ) {
      this.target[block] = -1;
      this.strength[block] = 0;
      return;
    }
    this.target[block] = winner;
    this.strength[block] = smoothstep(LEAD_MIN, LEAD_FULL, lead);
    const way = this.wayFrom(blocks, bx, by, winner, loser);
    if (way != null) {
      this.aim[block] = way;
    }
  }

  /**
   * True where both colonies have bacteria in the block itself - the line
   * they fight along, not the blocks behind it.
   */
  private meetIn(
    blocks: BlockCounts,
    block: number,
    winner: number,
    loser: number
  ): boolean {
    return blocks.counts[winner][block] > 0 && blocks.counts[loser][block] > 0;
  }

  /** True for a block whose averages hold nothing yet. */
  private lastSeenFresh(block: number): boolean {
    const { colonies, slow } = this;
    let sum = 0;
    for (let colony = 0; colony < colonies; colony++) {
      sum += slow[block * colonies + colony];
    }
    return sum === 0;
  }

  /**
   * The way from the winner's bacteria in the block's neighbourhood to the
   * loser's, as an angle - null where both sit in the same place.
   */
  private wayFrom(
    blocks: BlockCounts,
    bx: number,
    by: number,
    winner: number,
    loser: number
  ): number | null {
    const from = this.centreOf(blocks.counts[winner], bx, by);
    const to = this.centreOf(blocks.counts[loser], bx, by);
    if (from == null || to == null) {
      return null;
    }
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    if (dx * dx + dy * dy < 0.01) {
      return null;
    }
    return Math.atan2(dy, dx);
  }

  /** A colony's centre in the block's neighbourhood, in blocks from it. */
  private centreOf(
    counts: Uint32Array,
    bx: number,
    by: number
  ): [number, number] | null {
    const { blocksX, blocksY } = this;
    let sum = 0;
    let x = 0;
    let y = 0;
    for (const dy of NEIGHBOURS) {
      const row = by + dy;
      if (row < 0 || row >= blocksY) {
        continue;
      }
      for (const dx of NEIGHBOURS) {
        const column = bx + dx;
        if (column < 0 || column >= blocksX) {
          continue;
        }
        const n = counts[row * blocksX + column];
        sum += n;
        x += n * dx;
        y += n * dy;
      }
    }
    return sum > 0 ? [x / sum, y / sum] : null;
  }

  /** Moves what is shown towards what the counts said, `deltaSec` on. */
  private ease(deltaSec: number): void {
    const rise = 1 - Math.exp(-deltaSec / RISE_SEC);
    const fade = 1 - Math.exp(-deltaSec / FADE_SEC);
    const flip = 1 - Math.exp(-deltaSec / FLIP_SEC);
    const turn = 1 - Math.exp(-deltaSec / RISE_SEC);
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
