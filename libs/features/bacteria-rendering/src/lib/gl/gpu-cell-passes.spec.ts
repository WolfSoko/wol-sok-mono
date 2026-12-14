import { gameBalance } from '@wolsok/feat-shared-bacteria-engine';
import { GridTick } from '@wolsok/feat-shared-bacteria-engine/gpu';
import { GpuCellPasses } from './gpu-cell-passes';
import { diagnose } from './gl-diagnostics';
import { GpuIntRules } from './gpu-rules';
import { fakeGl, glConstant } from './testing/fake-gl';

describe('GpuCellPasses', () => {
  const arena = {
    width: 32,
    height: 16,
    layout: {
      blocksX: 4,
      blocksY: 2,
      cellSize: 8,
      width: 4,
      height: 4,
      arenaWidth: 32,
      arenaHeight: 16,
    },
  };

  function passes() {
    const fake = fakeGl();
    const balance = gameBalance;
    const cellPasses = new GpuCellPasses(
      fake.gl,
      balance,
      new GpuIntRules(balance, 1)
    );
    return { fake, cellPasses };
  }

  it('renders without dithering, which would change the integers the glow packs', () => {
    const { fake, cellPasses } = passes();

    cellPasses.allocate(arena);

    expect(fake.callsOf('disable', glConstant('DITHER'))).toBeGreaterThan(0);
  });

  it('switches dithering off again for every new arena', () => {
    const { fake, cellPasses } = passes();
    cellPasses.allocate(arena);
    const before = fake.callsOf('disable', glConstant('DITHER'));

    cellPasses.allocate(arena);

    expect(fake.callsOf('disable', glConstant('DITHER'))).toBe(before + 1);
  });

  /** The first tick of a match with two colonies, no report yet. */
  const FIRST_TICK = {
    step: 1,
    mostSteps: 1,
    escapeSteps: 0,
    colonies: 2,
    report: null,
    reportStep: 0,
    generation: [],
  };
  const sink = { take: jest.fn() };

  /** The passes a tick draws, on a new arena. */
  function drawsOf(tick: typeof FIRST_TICK): number {
    const { fake, cellPasses } = passes();
    cellPasses.allocate(arena);
    cellPasses.runTick(tick, sink);
    return fake.callsOf('drawArrays');
  }

  it('draws two passes for each step: the intents, and the state they leave', () => {
    const still = drawsOf({ ...FIRST_TICK, mostSteps: 0 });

    expect(drawsOf({ ...FIRST_TICK, mostSteps: 3 })).toBe(still + 3 * 2);
    expect(drawsOf({ ...FIRST_TICK, mostSteps: 0, escapeSteps: 2 })).toBe(
      still + 2 * 2
    );
  });

  /** A report of a colony in the arena's first block, and one without bacteria. */
  function cornerReport(): NonNullable<GridTick['report']> {
    const blocks = arena.layout.blocksX * arena.layout.blocksY;
    const inFirstBlock = new Uint32Array(blocks);
    inFirstBlock[0] = 1;
    return {
      colonies: [],
      eaters: [],
      blockCounts: [inFirstBlock, new Uint32Array(blocks)],
      poisoned: 0,
    };
  }

  it('runs the ticks a wall shoves bacteria on the active area too', () => {
    const { fake, cellPasses } = passes();
    cellPasses.allocate(arena);
    const corner = cornerReport();
    // A wall moves every tick; the report in hand is the tick's before.
    const shoved = (step: number): GridTick => ({
      ...FIRST_TICK,
      step,
      mostSteps: 0,
      escapeSteps: 1,
      report: step > 1 ? corner : null,
      reportStep: step - 1,
    });
    // The first ticks run the whole arena, and the next ones still cover it.
    const WHOLE_ARENA_TICKS = 6;
    for (let step = 1; step <= WHOLE_ARENA_TICKS; step++) {
      cellPasses.runTick(shoved(step), sink);
    }
    expect(fake.callsOf('scissor')).toBe(0);
    const drawsBefore = fake.callsOf('drawArrays');

    cellPasses.runTick(shoved(WHOLE_ARENA_TICKS + 1), sink);

    // Two ticks of reach - a child, a cell to spare and the shove each -
    // around the block, rounded up to the area's lattice of half a block:
    // the escape step, the crush, the combat, the feeding and the
    // division, each scissored to it.
    const reach = 2 * (2 + 1);
    const onLattice = Math.ceil(reach / 4) * 4;
    const side = Math.min(arena.height, 8 + onLattice);
    const scissored = fake.callsOf('scissor', 0, 0, 8 + onLattice, side);
    expect(scissored).toBe(2 + 3 + 2);
    expect(fake.callsOf('scissor')).toBe(scissored);
    expect(fake.callsOf('drawArrays') - drawsBefore).toBeGreaterThan(scissored);
  });

  it('never asks for GL errors while nobody diagnoses its context', () => {
    const { fake, cellPasses } = passes();
    cellPasses.allocate(arena);

    cellPasses.runTick(FIRST_TICK, sink);

    expect(fake.callsOf('getError')).toBe(0);
  });

  it('checks its tick for GL errors while the context is diagnosed', () => {
    const { fake, cellPasses } = passes();
    cellPasses.allocate(arena);
    const diagnostics = diagnose(fake.gl);
    fake.failOn('readPixels', glConstant('INVALID_OPERATION'));

    cellPasses.runTick({ ...FIRST_TICK, step: 2 }, sink);
    cellPasses.runTick({ ...FIRST_TICK, step: 3 }, sink);

    expect(fake.callsOf('getError')).toBeGreaterThan(0);
    expect(diagnostics.errors().map(({ pass }) => pass)).toEqual([
      'simulation tick',
    ]);
  });
});
