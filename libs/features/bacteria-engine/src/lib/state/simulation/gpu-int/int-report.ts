import { ZONE_CODE, ZONE_SHIFT } from '../../levels/zones';
import {
  LOSER_SHIFT,
  MAX_GPU_COLONIES,
  POISONED,
  RECORD_MASK,
  REPORT_ROWS,
} from '../grid-format';
import { ReportLayout } from '../simulation-report';
import { IntGrid } from './int-reference';

// Module-local copies of what the loops read per cell: a CommonJS build
// reads an imported binding through a getter on every use.
const POISON_BIT = POISONED;
const RECORD_BITS = RECORD_MASK;
const LOSER_BITS = LOSER_SHIFT;
const ZONE_BITS = ZONE_SHIFT;
const ZONE_HILL = ZONE_CODE.hill;
const COLONIES = MAX_GPU_COLONIES;
const ROW_PELLETS = REPORT_ROWS.pellets;
const ROW_CAPTURES = REPORT_ROWS.captures;
const ROW_LOSSES = REPORT_ROWS.losses;
const ROW_HILL = REPORT_ROWS.hill;
/** The rows whose totals run on from report to report. */
const CARRIED_ROWS = [ROW_PELLETS, ROW_CAPTURES, ROW_LOSSES];

/** What the report pass reads besides the state, the record and the mask. */
export interface IntReportInputs {
  /**
   * Per pellet: x and y in cells and its amount flag - the float uniform
   * `uPellets`, taken as 32 bit floats and truncated to the cell as the
   * shader's `ivec2(...)` does.
   */
  pellets: ArrayLike<number>;
  pelletCount: number;
  /** Chebyshev reach of a pellet. */
  pelletRadius: number;
  /** True on a map with a zone to hold - `uCountHill`. */
  countHill: boolean;
}

/**
 * `REPORT_FRAGMENT` in TypeScript: the raw report - four uints per texel,
 * as the GPU reads it back - of the state at the end of a tick (`grid`)
 * and the record combat left in `events`, carrying the running totals on
 * from `previous` (the last report, all zeros at the start of a match).
 * `decodeReport` turns it into numbers either way.
 *
 * The sums are counts, so the order they are added in changes nothing;
 * the code counts cell by cell rather than texel by texel, as the GPU does.
 */
export function intReport(
  grid: IntGrid,
  events: Uint16Array,
  layout: ReportLayout,
  inputs: IntReportInputs,
  previous: Uint32Array | null,
  out: Uint32Array = new Uint32Array(layout.width * layout.height * 4)
): Uint32Array {
  const { width, height, state, mask } = grid;
  out.fill(0);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const owner = state[at];
      if (owner !== 0) {
        countBacterium(out, layout, x, y, owner, state[at + 1]);
      }
    }
  }

  carryTotals(out, layout, previous);
  const countHill = inputs.countHill;
  const columns = countedColumns(layout, width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < columns; x++) {
      const cell = y * width + x;
      const record = events[cell * 4 + 3];
      const owner = countHill ? state[cell * 4] : 0;
      if (record === 0 && owner === 0) {
        continue;
      }
      countRecord(out, layout, x, record);
      if (owner !== 0 && mask[cell] >> ZONE_BITS === ZONE_HILL) {
        countOnHill(out, layout, x, owner);
      }
    }
  }

  countEaters(out, grid, layout, inputs);
  return out;
}

/**
 * What {@link intSparseReport} counts instead of walking the arena: the
 * cells holding a bacterium at the end of the tick, and the cells combat
 * (or a wall) left a record in, with those records - a bacterium takes its
 * record along when it moves, so the state no longer tells where they were.
 */
export interface IntReportCells {
  occupied: Int32Array;
  occupiedCount: number;
  /** The cells with a record after combat, each once. */
  events: Int32Array;
  /** The record of each of {@link events}. */
  records: Uint16Array;
  eventCount: number;
}

/**
 * {@link intReport} from the bacteria and the records alone, to the same
 * report: an arena is mostly empty, and an empty cell without a record
 * counts for nothing.
 */
export function intSparseReport(
  grid: IntGrid,
  cells: IntReportCells,
  layout: ReportLayout,
  inputs: IntReportInputs,
  previous: Uint32Array | null,
  out: Uint32Array = new Uint32Array(layout.width * layout.height * 4)
): Uint32Array {
  const { width, state, mask } = grid;
  out.fill(0);

  const countHill = inputs.countHill;
  const columns = countedColumns(layout, width);
  const { occupied, occupiedCount, events, records, eventCount } = cells;
  for (let j = 0; j < occupiedCount; j++) {
    const cell = occupied[j];
    const y = (cell / width) | 0;
    const x = cell - y * width;
    const owner = state[cell * 4];
    countBacterium(out, layout, x, y, owner, state[cell * 4 + 1]);
    if (countHill && x < columns && mask[cell] >> ZONE_BITS === ZONE_HILL) {
      countOnHill(out, layout, x, owner);
    }
  }

  carryTotals(out, layout, previous);
  for (let k = 0; k < eventCount; k++) {
    const x = events[k] % width;
    if (x < columns) {
      countRecord(out, layout, x, records[k]);
    }
  }

  countEaters(out, grid, layout, inputs);
  return out;
}

/** The first texel of a row below the blocks' counts and energies. */
function rowAt(layout: ReportLayout, row: number): number {
  return (2 * layout.blocksY + row) * layout.width * 4;
}

/** The cell columns the rows below the blocks count: those of a block. */
function countedColumns(layout: ReportLayout, width: number): number {
  return Math.min(width, layout.blocksX * layout.cellSize);
}

/** A bacterium into its coarse cell: one more of its colony, and its energy. */
function countBacterium(
  out: Uint32Array,
  layout: ReportLayout,
  x: number,
  y: number,
  owner: number,
  energy: number
): void {
  const { cellSize } = layout;
  const block =
    (Math.floor(y / cellSize) * layout.width + Math.floor(x / cellSize)) * 4 +
    owner -
    1;
  out[block]++;
  const energyAt = block + layout.blocksY * layout.width * 4;
  out[energyAt] = (out[energyAt] + energy) >>> 0;
}

/**
 * Captures and losses run on from the last report, the deaths by
 * antibiotic too; the hold zone is counted afresh.
 */
function carryTotals(
  out: Uint32Array,
  layout: ReportLayout,
  previous: Uint32Array | null
): void {
  if (previous == null) {
    return;
  }
  for (const row of CARRIED_ROWS) {
    const start = rowAt(layout, row);
    out.set(previous.subarray(start, start + layout.width * 4), start);
  }
}

/** A cell's record into its column: a death by poison, a capture, a loss. */
function countRecord(
  out: Uint32Array,
  layout: ReportLayout,
  x: number,
  record: number
): void {
  const column = Math.floor(x / layout.cellSize) * 4;
  if ((record & POISON_BIT) !== 0) {
    countIn(out, rowAt(layout, ROW_PELLETS) + column + 1);
  }
  const capturer = record & RECORD_BITS;
  if (capturer !== 0) {
    countIn(out, rowAt(layout, ROW_CAPTURES) + column + capturer - 1);
  }
  const loser = (record >> LOSER_BITS) & RECORD_BITS;
  if (loser !== 0) {
    countIn(out, rowAt(layout, ROW_LOSSES) + column + loser - 1);
  }
}

/** A bacterium on the zone to hold into its column. */
function countOnHill(
  out: Uint32Array,
  layout: ReportLayout,
  x: number,
  owner: number
): void {
  const column = Math.floor(x / layout.cellSize) * 4;
  countIn(out, rowAt(layout, ROW_HILL) + column + owner - 1);
}

/** The pellets' eaters ride along in the row of the deaths by antibiotic. */
function countEaters(
  out: Uint32Array,
  grid: IntGrid,
  layout: ReportLayout,
  inputs: IntReportInputs
): void {
  const { width, height, state } = grid;
  const radius = inputs.pelletRadius;
  const byColony = new Uint32Array(COLONIES);
  const row = rowAt(layout, ROW_PELLETS);
  for (let i = 0; i < layout.width; i++) {
    byColony.fill(0);
    if (i < inputs.pelletCount) {
      const px = Math.trunc(Math.fround(inputs.pellets[i * 3]));
      const py = Math.trunc(Math.fround(inputs.pellets[i * 3 + 1]));
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const x = px + dx;
          const y = py + dy;
          if (x < 0 || y < 0 || x >= width || y >= height) {
            continue;
          }
          const owner = state[(y * width + x) * 4];
          if (owner > 0 && owner <= COLONIES) {
            byColony[owner - 1]++;
          }
        }
      }
    }
    const at = row + i * 4;
    out[at + 2] = (byColony[0] | (byColony[1] << 16)) >>> 0;
    out[at + 3] = (byColony[2] | (byColony[3] << 16)) >>> 0;
  }
}

/** Adds one to a report texel's channel, wrapping as the GPU's uint does. */
function countIn(out: Uint32Array, at: number): void {
  out[at] = (out[at] + 1) >>> 0;
}
