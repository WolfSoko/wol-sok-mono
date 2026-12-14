import { WALL_BIT } from '../../levels/zones';
import { ReportLayout } from '../simulation-report';
import {
  beginIntClaimSteps,
  INT_KIND,
  INT_RECORD,
  intClaimStep,
  intCombatCells,
  IntGrid,
  intHunt,
  IntPassScratch,
} from './int-reference';
import { IntReportInputs, intSparseReport } from './int-report';
import { IntTickInputs } from './int-tick';

// Module-local copies of what the loops read per bacterium: a CommonJS
// build reads an imported binding through a getter on every use.
const WALL = WALL_BIT;
const RECORD_MASK = INT_RECORD.mask;
const LOSER_SHIFT = INT_RECORD.loserShift;
/** The values of a texel: owner, energy, food, record. */
const TEXEL = 4;
const ENERGY = 1;
const FOOD = 2;
const RECORD = 3;
/** The most food a texel holds. */
const FOOD_MAX = 0xffff;

/** The eight neighbours, in the shaders' order: x, then y. */
const NX = Int8Array.of(-1, 0, 1, -1, 1, -1, 0, 1);
const NY = Int8Array.of(-1, -1, -1, 0, 0, 1, 1, 1);

/**
 * The ticks of a match of the deterministic simulation on the CPU (ADR
 * 0015), to the very state `intReferenceTick` lands on, tick for tick - but
 * on the cells that hold a bacterium only. An arena is a few percent
 * bacteria, and the reference's passes, shaped like the shaders, walk every
 * cell of it eight times a tick.
 *
 * It keeps, from pass to pass and from tick to tick, the list of the cells
 * holding a bacterium (`IntPassScratch`), and changes the one state in
 * place: every pass visits the bacteria, and the few empty cells the tick
 * before left food or a record in. The reference stays the port of the
 * shaders the GPU is checked against; `int-sparse-tick.spec.ts` holds the
 * two together.
 */
export class IntSparseTick {
  private readonly width: number;
  private readonly height: number;
  private readonly scratch: IntPassScratch;
  /** Combat's texels, four per bacterium in the list's order - see `combat`. */
  private readonly fought: Uint16Array;
  /** Bacteria per colony and coarse cell - `intInfluence`, kept for reuse. */
  private counts = new Uint32Array(0);
  /** The hunt of every colony - `intHunt`, kept for reuse. */
  private hunt = new Int32Array(0);
  /**
   * The cells this tick's crush and combat left a record in, with those
   * records: what the report counts, and what feeding reads.
   */
  private events: Int32Array;
  private readonly records: Uint16Array;
  private eventCount = 0;
  /**
   * The cells that may hold food or a record without a bacterium: the
   * events of the tick before, or what a state brought along.
   */
  private leftovers: Int32Array;
  private leftoverCount = 0;
  /** The state the lists describe, null before the first tick on one. */
  private tracked: Uint16Array | null = null;

  public constructor(width: number, height: number) {
    const cells = width * height;
    this.width = width;
    this.height = height;
    this.scratch = new IntPassScratch(width, height);
    this.fought = new Uint16Array(cells * TEXEL);
    this.events = new Int32Array(cells);
    this.records = new Uint16Array(cells);
    this.leftovers = new Int32Array(cells);
  }

  /**
   * Call when the walls changed, or the state by anything but {@link run}:
   * the next tick reads the arena afresh. A new state array is noticed
   * without.
   */
  public forget(): void {
    this.tracked = null;
  }

  /**
   * One tick on the grid's state, in place, in the order `GridWar.step`
   * runs its passes: the hunt, escaping a wall, crushing, combat, feeding,
   * division and the steps of moving.
   */
  public run(grid: IntGrid, inputs: IntTickInputs): void {
    if (grid.width !== this.width || grid.height !== this.height) {
      throw new RangeError(
        `A ${grid.width}x${grid.height} grid on a tick for ${this.width}x${this.height}`
      );
    }
    if (this.tracked === grid.state) {
      // What the last tick's events left behind is this tick's to clear.
      const events = this.events;
      this.events = this.leftovers;
      this.leftovers = events;
      this.leftoverCount = this.eventCount;
    } else {
      this.track(grid);
    }
    this.eventCount = 0;

    const { pass } = inputs;
    const { scratch } = this;
    const hunt = this.huntOf(grid, pass.cellSize);
    for (let step = 0; step < inputs.escapeSteps; step++) {
      intClaimStep(grid, pass, hunt, INT_KIND.escape, step, scratch);
    }
    this.crush(grid);
    this.combat(grid, inputs);
    this.feed(grid, inputs.match.feed);
    intClaimStep(grid, pass, hunt, INT_KIND.divide, 0, scratch);
    for (let step = 0; step < inputs.moveSteps; step++) {
      intClaimStep(grid, pass, hunt, INT_KIND.move, step, scratch);
    }
  }

  /**
   * The report of the tick {@link run} ran last on this grid - `intReport`
   * of its state and of the records combat left.
   */
  public report(
    grid: IntGrid,
    layout: ReportLayout,
    inputs: IntReportInputs,
    previous: Uint32Array | null,
    out?: Uint32Array
  ): Uint32Array {
    const { occupied, occupiedCount } = this.scratch;
    const { events, records, eventCount } = this;
    return intSparseReport(
      grid,
      { occupied, occupiedCount, events, records, eventCount },
      layout,
      inputs,
      previous,
      out
    );
  }

  /** Reads a state the lists do not describe yet: every cell, once. */
  private track(grid: IntGrid): void {
    const { state } = grid;
    beginIntClaimSteps(grid, this.scratch);
    const leftovers = this.leftovers;
    let count = 0;
    for (let cell = 0; cell < this.width * this.height; cell++) {
      const at = cell * TEXEL;
      if (state[at] === 0 && (state[at + FOOD] | state[at + RECORD]) !== 0) {
        leftovers[count++] = cell;
      }
    }
    this.leftoverCount = count;
    this.tracked = state;
  }

  /** `intHunt` of `intInfluence`, counted from the bacteria alone. */
  private huntOf(grid: IntGrid, cellSize: number): Int32Array {
    const { width, state } = grid;
    const blocksX = Math.ceil(width / cellSize);
    const blocksY = Math.ceil(grid.height / cellSize);
    const blocks = blocksX * blocksY;
    if (this.counts.length !== blocks * TEXEL) {
      this.counts = new Uint32Array(blocks * TEXEL);
      this.hunt = new Int32Array(blocks * TEXEL * 2);
    } else {
      this.counts.fill(0);
    }
    const counts = this.counts;
    const { occupied, occupiedCount } = this.scratch;
    for (let j = 0; j < occupiedCount; j++) {
      const cell = occupied[j];
      const y = (cell / width) | 0;
      const x = cell - y * width;
      const block =
        Math.floor(y / cellSize) * blocksX + Math.floor(x / cellSize);
      counts[block * TEXEL + state[cell * TEXEL] - 1]++;
    }
    return intHunt(counts, blocksX, blocksY, this.hunt);
  }

  /**
   * `intCrush`: every record starts the frame at none, and a bacterium on a
   * wall is lost to nobody.
   */
  private crush(grid: IntGrid): void {
    const { state, mask } = grid;
    const { scratch, leftovers } = this;
    for (let k = 0; k < this.leftoverCount; k++) {
      state[leftovers[k] * TEXEL + RECORD] = 0;
    }
    const { occupied } = scratch;
    // Downwards: a crushed bacterium's slot goes to the last one.
    for (let j = scratch.occupiedCount - 1; j >= 0; j--) {
      const cell = occupied[j];
      const at = cell * TEXEL;
      if ((mask[cell] & WALL) === 0) {
        state[at + RECORD] = 0;
        continue;
      }
      const record = state[at] << LOSER_SHIFT;
      state[at] = 0;
      state[at + ENERGY] = 0;
      state[at + FOOD] = 0;
      state[at + RECORD] = record;
      scratch.vacate(j, mask);
      this.addEvent(cell, record);
    }
  }

  /**
   * `intCombat`: every bacterium reads the state as it was, so the texels
   * are worked out first and written back after.
   */
  private combat(grid: IntGrid, inputs: IntTickInputs): void {
    const { state, mask } = grid;
    const { scratch, fought } = this;
    const { occupied } = scratch;
    const count = scratch.occupiedCount;
    intCombatCells(
      grid,
      {
        ...inputs.combat,
        seed: inputs.pass.seed,
        match: inputs.match,
        effects: inputs.pass.effects,
      },
      occupied,
      count,
      fought,
      true
    );
    // Downwards: a dead bacterium's slot goes to the last one, written back
    // already.
    for (let j = count - 1; j >= 0; j--) {
      const cell = occupied[j];
      const at = cell * TEXEL;
      const from = j * TEXEL;
      const owner = fought[from];
      const record = fought[from + RECORD];
      state[at] = owner;
      state[at + ENERGY] = fought[from + ENERGY];
      state[at + FOOD] = fought[from + FOOD];
      state[at + RECORD] = record;
      if (record !== 0) {
        this.addEvent(cell, record);
      }
      if (owner === 0) {
        scratch.vacate(j, mask);
      }
    }
  }

  /**
   * `intFeed`: no cell keeps food but the ones a kill leaves it in - the
   * captured cell and the killer's bacteria around it.
   */
  private feed(grid: IntGrid, feed: number): void {
    const { width, height, state } = grid;
    const { leftovers, events, records, eventCount } = this;
    for (let k = 0; k < this.leftoverCount; k++) {
      state[leftovers[k] * TEXEL + FOOD] = 0;
    }
    const ownFood = Math.min(feed, FOOD_MAX);
    for (let k = 0; k < eventCount; k++) {
      if ((records[k] & RECORD_MASK) !== 0) {
        state[events[k] * TEXEL + FOOD] = ownFood;
      }
    }
    for (let k = 0; k < eventCount; k++) {
      const killer = records[k] & RECORD_MASK;
      if (killer === 0) {
        continue;
      }
      const cell = events[k];
      const y = (cell / width) | 0;
      const x = cell - y * width;
      for (let i = 0; i < NX.length; i++) {
        const nx = x + NX[i];
        const ny = y + NY[i];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) {
          continue;
        }
        const at = (ny * width + nx) * TEXEL;
        if (state[at] === killer) {
          // Each addition capped, which caps the sum the same way.
          state[at + FOOD] = Math.min(state[at + FOOD] + feed, FOOD_MAX);
        }
      }
    }
  }

  private addEvent(cell: number, record: number): void {
    this.events[this.eventCount] = cell;
    this.records[this.eventCount++] = record;
  }
}
