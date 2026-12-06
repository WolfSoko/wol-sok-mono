import { Rect } from '@wolsok/feat-shared-bacteria-engine';
import {
  GridTick,
  READBACK_SLOTS,
} from '@wolsok/feat-shared-bacteria-engine/gpu';

/**
 * Above this share of the arena, one pass over all of it is about as cheap
 * as one over the area.
 */
const WHOLE_SHARE = 0.9;

/**
 * Ticks the area keeps covering a spot after the colonies left it - or
 * after the last of a colony died there - so every state texture is written
 * empty there before the passes stop at it. One tick writes all three; the
 * others are to spare.
 */
export const AREA_HISTORY = 3;

/** Ticks of reach kept - a report further behind runs the whole arena. */
const REACH_HISTORY = READBACK_SLOTS + 3;

/**
 * The widest lattice that is half a report block fine. A small grid's reach
 * is a few cells, and rounding it up to whole blocks would add half as much
 * again; on a big grid the reach is many blocks and the lattice stays
 * small.
 */
const FINE_COLUMNS = 160;

/**
 * What a rect of the area costs a tick besides its cells, in cells: every
 * cell pass sets a scissor and draws once more for it. Two rects that take
 * in fewer cells as one are one.
 */
const RECT_COST = 4096;

/** The most rects an area is drawn as. */
const MOST_RECTS = 12;

/** The report's coarse blocks, as far as the area reads them. */
export interface AreaBlocks {
  blocksX: number;
  blocksY: number;
  /** Cells along a block's side. */
  cellSize: number;
}

/** What the area reads of a tick. */
export type AreaTick = Pick<
  GridTick,
  'step' | 'mostSteps' | 'escapeSteps' | 'report' | 'reportStep'
>;

/**
 * Where a tick's cell passes have to run: every cell a bacterium may have
 * reached by the end of the tick, and the cells of the last ticks. Everywhere
 * else the arena is empty in every state texture, and a pass would only
 * write empty cells over empty ones (ADR 0015, steps 10 and 13).
 *
 * The report in hand says which of its coarse blocks held a bacterium.
 * Each is grown by how far a bacterium gets in the ticks since - a step per
 * move, one more for a child, one to spare, and as far as a wall shoves it
 * in a tick it escapes one: an escape step moves a bacterium one cell, as a
 * move does - on a lattice of half or whole blocks, the reach rounded up to
 * it. A colony that reaches across the arena in a thin line, or left a few
 * bacteria behind, so costs the cells around its bacteria, not the box
 * around all of them. The passes draw the area as a few rects - see
 * {@link Cover} - which hold all of it, and some cells around it.
 *
 * The whole arena runs while no report is in hand, for the first ticks,
 * whose state textures still hold the last match, when the report is
 * further behind than the reach kept, and once the area covers most of it.
 */
export class ActiveArea {
  /** Cells along a lattice cell's side: a divisor of the report's block. */
  public readonly grain: number;
  private readonly columns: number;
  private readonly rows: number;
  /** Lattice cells along a report block's side. */
  private readonly perBlock: number;
  /**
   * The lattice cells of the last ticks' own areas, newest first: 1 where a
   * bacterium may have got to in that tick.
   */
  private readonly masks: Uint8Array[];
  /** How many of {@link masks} hold a tick of this match. */
  private kept = 0;
  /** The blocks holding a bacterium, grown along their rows only. */
  private readonly grownRows: Uint8Array;
  /** Per column, the lattice rows since one of {@link grownRows} was set. */
  private readonly since: Uint16Array;
  /** A row's runs of set cells, each a from and a to. */
  private readonly runs: Int32Array;
  /** How far a bacterium got in each of the last ticks, newest first. */
  private readonly recentReach: number[] = [];

  public constructor(
    private readonly width: number,
    private readonly height: number,
    private readonly blocks: AreaBlocks
  ) {
    const { cellSize } = blocks;
    const half = cellSize / 2;
    this.grain =
      Number.isInteger(half) && Math.ceil(width / half) <= FINE_COLUMNS
        ? half
        : cellSize;
    this.perBlock = cellSize / this.grain;
    this.columns = Math.ceil(width / this.grain);
    this.rows = Math.ceil(height / this.grain);
    const cells = this.columns * this.rows;
    this.masks = Array.from(
      { length: AREA_HISTORY + 1 },
      () => new Uint8Array(cells)
    );
    this.grownRows = new Uint8Array(cells);
    this.since = new Uint16Array(this.columns);
    // At most every other cell starts a run.
    this.runs = new Int32Array(this.columns + 2);
  }

  /** Forgets the ticks before: a new match starts on the whole arena. */
  public restart(): void {
    this.kept = 0;
    this.recentReach.length = 0;
  }

  /**
   * The rects, in cells, this tick's cell passes run on, or null for the
   * whole arena. Call once per tick, in order.
   */
  public next(tick: AreaTick): Rect[] | null {
    const reach = this.recentReach;
    reach.unshift(tick.mostSteps + 2 + tick.escapeSteps);
    reach.length = Math.min(reach.length, REACH_HISTORY);

    const own = this.masks[this.masks.length - 1];
    this.masks.pop();
    this.masks.unshift(own);
    this.kept = Math.min(this.kept + 1, this.masks.length);

    const { report } = tick;
    const margin =
      report == null || tick.step <= AREA_HISTORY
        ? null
        : reachSinceReport(reach, tick.step - tick.reportStep);
    if (report == null || margin === null) {
      own.fill(1);
      return null;
    }
    this.markReachable(report.blockCounts, margin, own);
    return this.rects();
  }

  /**
   * Sets, in `out`, the lattice cells within `margin` cells of a block
   * holding a bacterium - a block's cells grown by the margin, rounded up
   * to the lattice, sideways and then up and down.
   */
  private markReachable(
    blockCounts: readonly Uint32Array[],
    margin: number,
    out: Uint8Array
  ): void {
    const { columns, rows, perBlock, grownRows, since } = this;
    const { blocksX, blocksY } = this.blocks;
    const reach = Math.ceil(margin / this.grain);

    grownRows.fill(0);
    for (let by = 0; by < blocksY; by++) {
      for (let bx = 0; bx < blocksX;) {
        if (!holdsBacteria(blockCounts, by * blocksX + bx)) {
          bx++;
          continue;
        }
        const first = bx;
        while (bx < blocksX && holdsBacteria(blockCounts, by * blocksX + bx)) {
          bx++;
        }
        const from = Math.max(0, first * perBlock - reach);
        const to = Math.min(columns, bx * perBlock + reach);
        const lastRow = Math.min(rows, (by + 1) * perBlock);
        for (let row = by * perBlock; row < lastRow; row++) {
          grownRows.fill(1, row * columns + from, row * columns + to);
        }
      }
    }

    // A cell is reached from a grown row at most `reach` rows above it or
    // below: one sweep down the columns, one up.
    const far = reach + 1;
    since.fill(far);
    for (let row = 0; row < rows; row++) {
      const at = row * columns;
      for (let column = 0; column < columns; column++) {
        const rowsSince = grownRows[at + column]
          ? 0
          : Math.min(far, since[column] + 1);
        since[column] = rowsSince;
        out[at + column] = rowsSince <= reach ? 1 : 0;
      }
    }
    since.fill(far);
    for (let row = rows - 1; row >= 0; row--) {
      const at = row * columns;
      for (let column = 0; column < columns; column++) {
        const rowsSince = grownRows[at + column]
          ? 0
          : Math.min(far, since[column] + 1);
        since[column] = rowsSince;
        if (rowsSince <= reach) {
          out[at + column] = 1;
        }
      }
    }
  }

  /**
   * The lattice cells set in any of the ticks kept, covered by rects in
   * cells - see {@link Cover}. Null once they cover most of the arena.
   */
  private rects(): Rect[] | null {
    const { columns, rows, grain, width, height, masks, kept, runs } = this;
    const covers: Cover[] = [];
    let open: Cover[] = [];
    let next: Cover[] = [];
    const owners: (Cover | null)[] = [];
    for (let row = 0; row < rows; row++) {
      const at = row * columns;
      let length = 0;
      for (let column = 0; column < columns;) {
        if (!setInAny(masks, kept, at + column)) {
          column++;
          continue;
        }
        runs[length++] = column;
        while (column < columns && setInAny(masks, kept, at + column)) {
          column++;
        }
        runs[length++] = column;
      }

      for (const cover of open) {
        cover.from = columns;
        cover.to = 0;
        cover.added = 0;
      }
      for (let run = 0; run < length; run += 2) {
        const owner = soleCoverAbove(open, runs[run], runs[run + 1]);
        owners[run] = owner;
        if (owner != null) {
          owner.from = Math.min(owner.from, runs[run]);
          owner.to = Math.max(owner.to, runs[run + 1]);
          owner.added += runs[run + 1] - runs[run];
        }
      }
      next.length = 0;
      for (const cover of open) {
        cover.grows = cover.added > 0 && this.growsDown(cover, row);
        if (cover.grows) {
          next.push(cover);
        }
      }
      for (let run = 0; run < length; run += 2) {
        if (owners[run]?.grows !== true) {
          const cover = coverOf(runs[run], runs[run + 1], row);
          covers.push(cover);
          next.push(cover);
        }
      }
      const spare = open;
      open = next;
      next = spare;
    }
    mergeCheapCovers(covers, RECT_COST / (grain * grain));

    let covered = 0;
    const rects = covers.map((cover) => {
      const x = cover.x0 * grain;
      const y = cover.y0 * grain;
      const rect = {
        x,
        y,
        width: Math.min(width, cover.x1 * grain) - x,
        height: Math.min(height, cover.y1 * grain) - y,
      };
      covered += rect.width * rect.height;
      return rect;
    });
    return covered > WHOLE_SHARE * width * height ? null : rects;
  }

  /**
   * Takes the row's runs a cover alone lies above into it, if the cells it
   * then covers for nothing still cost less than a rect of their own.
   */
  private growsDown(cover: Cover, row: number): boolean {
    const x0 = Math.min(cover.x0, cover.from);
    const x1 = Math.max(cover.x1, cover.to);
    const cells = cover.cells + cover.added;
    const wasted = (x1 - x0) * (row + 1 - cover.y0) - cells;
    if (wasted * this.grain * this.grain > RECT_COST) {
      return false;
    }
    cover.x0 = x0;
    cover.x1 = x1;
    cover.y1 = row + 1;
    cover.cells = cells;
    return true;
  }
}

/**
 * A rect of the area, in lattice cells, while the area is covered. A cover
 * starts as a run of set cells in a row and grows down the rows, around
 * the runs below it, as long as that wastes fewer cells than
 * {@link RECT_COST}; covers that are cheaper as one are merged at the end.
 * So a blob ends up in a box, and a colony stretched across the arena in a
 * few of them. Covers may overlap.
 */
interface Cover {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** The set cells it was built around. */
  cells: number;
  /** Of the row at hand: the runs it alone lies above, and their cells. */
  from: number;
  to: number;
  added: number;
  /** True when it took the row at hand in. */
  grows: boolean;
}

function coverOf(from: number, to: number, row: number): Cover {
  return {
    x0: from,
    x1: to,
    y0: row,
    y1: row + 1,
    cells: to - from,
    from,
    to,
    added: 0,
    grows: true,
  };
}

/** The one cover above the run `from`..`to`, null for none or several. */
function soleCoverAbove(
  open: readonly Cover[],
  from: number,
  to: number
): Cover | null {
  let sole: Cover | null = null;
  for (const cover of open) {
    if (cover.x0 < to && from < cover.x1) {
      if (sole != null) {
        return null;
      }
      sole = cover;
    }
  }
  return sole;
}

function boxOf(cover: Cover): number {
  return (cover.x1 - cover.x0) * (cover.y1 - cover.y0);
}

/**
 * Merges the two covers whose box takes in the fewest cells neither held,
 * again and again, while that is fewer than `rectCost` lattice cells - or
 * there are more covers than {@link MOST_RECTS}.
 */
function mergeCheapCovers(covers: Cover[], rectCost: number): void {
  while (covers.length > 1) {
    let least = Infinity;
    let first = 0;
    let second = 0;
    for (let a = 0; a < covers.length; a++) {
      for (let b = a + 1; b < covers.length; b++) {
        const one = covers[a];
        const other = covers[b];
        const box =
          (Math.max(one.x1, other.x1) - Math.min(one.x0, other.x0)) *
          (Math.max(one.y1, other.y1) - Math.min(one.y0, other.y0));
        const taken = box - boxOf(one) - boxOf(other);
        if (taken < least) {
          least = taken;
          first = a;
          second = b;
        }
      }
    }
    if (least > rectCost && covers.length <= MOST_RECTS) {
      return;
    }
    const into = covers[first];
    const from = covers[second];
    into.x0 = Math.min(into.x0, from.x0);
    into.x1 = Math.max(into.x1, from.x1);
    into.y0 = Math.min(into.y0, from.y0);
    into.y1 = Math.max(into.y1, from.y1);
    covers.splice(second, 1);
  }
}

/** True when a colony has a bacterium in that report block. */
function holdsBacteria(
  blockCounts: readonly Uint32Array[],
  block: number
): boolean {
  for (const counts of blockCounts) {
    if (counts[block] > 0) {
      return true;
    }
  }
  return false;
}

/** True when one of the first `count` masks has that cell set. */
function setInAny(
  masks: readonly Uint8Array[],
  count: number,
  cell: number
): boolean {
  for (let index = 0; index < count; index++) {
    if (masks[index][cell] !== 0) {
      return true;
    }
  }
  return false;
}

/**
 * How far a bacterium may have got from where a report `behind` ticks old
 * saw it, by the end of this tick - from the reach of each of the last
 * ticks, newest first. The report counts the bacteria of its tick after
 * the combat, before they divided and moved, so its own tick counts as
 * well. Null when the reach of a tick that counts is no longer kept.
 */
export function reachSinceReport(
  recentReach: readonly number[],
  behind: number
): number | null {
  if (behind + 1 > recentReach.length) {
    return null;
  }
  let reach = 0;
  for (let tick = 0; tick <= behind; tick++) {
    reach += recentReach[tick];
  }
  return reach;
}
