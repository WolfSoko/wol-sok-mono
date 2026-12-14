import {
  CROWDED,
  crowdedArena,
  crowdedInputs,
} from '../../../../testing/crowded-arena';
import { WALL_BIT, ZONE_CODE, ZONE_SHIFT } from '../../levels/zones';
import { decodeReport, reportLayout } from '../simulation-report';
import { INT_RECORD, IntGrid, IntPassScratch } from './int-reference';
import { intReport, IntReportInputs } from './int-report';
import { IntSparseTick } from './int-sparse-tick';
import { intReferenceTick, IntTickInputs, IntTickTrace } from './int-tick';

const { width: WIDTH, height: HEIGHT, cellSize: CELL_SIZE } = CROWDED;
const COLONIES = 4;
const TEXEL = 4;
const layout = reportLayout(WIDTH, HEIGHT, CELL_SIZE);

function reportInputs(inputs: IntTickInputs): IntReportInputs {
  const { frame, pelletRadius } = inputs.combat;
  return {
    pellets: frame.pellets,
    pelletCount: frame.pelletCount,
    pelletRadius,
    countHill: true,
  };
}

/** The crowded arena with a zone to hold on its left, walls and all. */
function arenaWithHill(): IntGrid {
  const arena = crowdedArena();
  for (let y = 4; y < 12; y++) {
    for (let x = 2; x < 8; x++) {
      const cell = y * WIDTH + x;
      arena.mask[cell] =
        (ZONE_CODE.hill << ZONE_SHIFT) | (arena.mask[cell] & WALL_BIT);
    }
  }
  return arena;
}

/** What a tick left: its state, and the report of it. */
interface Played {
  state: Uint16Array;
  report: Uint32Array;
}

/**
 * The same match twice: on the reference, pass by pass into new states, and
 * on the sparse tick, in place. Every tick has to leave both the same state
 * and the same report.
 */
class BothTicks {
  public reference: IntGrid;
  public readonly sparse: IntGrid;
  public readonly ticks = new IntSparseTick(WIDTH, HEIGHT);
  private readonly scratch = new IntPassScratch(WIDTH, HEIGHT);
  private referenceReport: Uint32Array | null = null;
  private sparseReport: Uint32Array | null = null;
  private tick = 0;

  public constructor(arena: IntGrid) {
    this.reference = arena;
    this.sparse = {
      ...arena,
      state: arena.state.slice(),
      mask: arena.mask.slice(),
    };
  }

  /** Changes both arenas alike - the sparse one's arrays in place. */
  public change(edit: (grid: IntGrid) => void): void {
    edit(this.reference);
    edit(this.sparse);
  }

  /** Plays the next ticks on both, and returns what each one left. */
  public play(count: number): { reference: Played[]; sparse: Played[] } {
    const reference: Played[] = [];
    const sparse: Played[] = [];
    for (let i = 0; i < count; i++) {
      const inputs = crowdedInputs(++this.tick);
      reference.push(this.playReference(inputs));
      sparse.push(this.playSparse(inputs));
    }
    return { reference, sparse };
  }

  private playReference(inputs: IntTickInputs): Played {
    const trace: IntTickTrace = { combat: null };
    const state = intReferenceTick(this.reference, inputs, this.scratch, trace);
    this.reference = { ...this.reference, state };
    const report = intReport(
      this.reference,
      trace.combat ?? state,
      layout,
      reportInputs(inputs),
      this.referenceReport
    );
    this.referenceReport = report;
    return { state, report };
  }

  private playSparse(inputs: IntTickInputs): Played {
    this.ticks.run(this.sparse, inputs);
    const report = this.ticks.report(
      this.sparse,
      layout,
      reportInputs(inputs),
      this.sparseReport
    );
    this.sparseReport = report;
    // The state is changed in place: a copy of what this tick left.
    return { state: this.sparse.state.slice(), report };
  }
}

function emptyCells(grid: IntGrid): number[] {
  const cells: number[] = [];
  for (let cell = 0; cell < WIDTH * HEIGHT; cell++) {
    if (grid.state[cell * TEXEL] === 0) {
      cells.push(cell);
    }
  }
  return cells;
}

describe('IntSparseTick', () => {
  it('lands on the state and the report of the reference, tick for tick', () => {
    const { reference, sparse } = new BothTicks(arenaWithHill()).play(12);
    expect(sparse).toEqual(reference);

    // The arena is one where every pass has work: bacteria crushed by
    // walls, captured and fed, and some holding the zone.
    const report = decodeReport(reference[11].report, layout, COLONIES);
    expect(report.colonies.some(({ lost }) => lost > 0)).toBe(true);
    expect(report.colonies.some(({ captured }) => captured > 0)).toBe(true);
    expect(report.colonies.some(({ onHill }) => onHill > 0)).toBe(true);
  });

  it('clears the food and the records a state brought along in empty cells', () => {
    const arena = crowdedArena();
    const empty = emptyCells(arena);
    expect(empty.length).toBeGreaterThan(20);
    empty.forEach((cell, index) => {
      const at = cell * TEXEL;
      // Food, a record, or both - and a record naming a killer next to its
      // bacteria, which must feed nobody a tick late.
      arena.state[at + 2] = index % 3 === 0 ? 0 : 700 + index;
      arena.state[at + 3] =
        index % 2 === 0
          ? 0
          : (1 + (index % COLONIES)) | (1 << INT_RECORD.loserShift);
    });
    const { reference, sparse } = new BothTicks(arena).play(3);
    expect(sparse).toEqual(reference);
  });

  it('follows a state array it has not seen', () => {
    const both = new BothTicks(crowdedArena());
    const before = both.play(2);
    expect(before.sparse).toEqual(before.reference);
    const other = crowdedArena().state.reverse();
    // Reversed texels are no bacteria: take every fourth value as an owner.
    for (let at = 0; at < other.length; at += TEXEL) {
      other[at] = other[at] % (COLONIES + 1);
    }
    both.reference = { ...both.reference, state: other };
    both.sparse.state = other.slice();
    const after = both.play(3);
    expect(after.sparse).toEqual(after.reference);
  });

  it('reads the arena afresh once it is told to forget', () => {
    const both = new BothTicks(crowdedArena());
    const before = both.play(3);
    expect(before.sparse).toEqual(before.reference);
    both.change(({ state, mask }) => {
      for (let cell = 0; cell < WIDTH * HEIGHT; cell++) {
        const at = cell * TEXEL;
        if (cell % 7 === 0) {
          // A wall comes or goes, under a bacterium or not.
          mask[cell] ^= WALL_BIT;
        }
        if (cell % 5 === 0) {
          // A bacterium appears or is gone, by another hand than the tick's.
          state[at] = state[at] === 0 ? 1 + (cell % COLONIES) : 0;
          state[at + 1] = state[at] === 0 ? 0 : 0x2000;
        }
      }
    });
    both.ticks.forget();
    const after = both.play(3);
    expect(after.sparse).toEqual(after.reference);
  });

  it('refuses a grid of another size', () => {
    const ticks = new IntSparseTick(WIDTH, HEIGHT);
    const grid: IntGrid = {
      width: HEIGHT,
      height: WIDTH,
      state: new Uint16Array(WIDTH * HEIGHT * TEXEL),
      mask: new Uint8Array(WIDTH * HEIGHT),
    };
    expect(() => ticks.run(grid, crowdedInputs(1))).toThrow(RangeError);
  });
});
