import { Rect } from '@wolsok/feat-shared-bacteria-engine';
import {
  ActiveArea,
  AREA_HISTORY,
  AreaTick,
  reachSinceReport,
} from './active-area';

const BLOCK = 8;

type Report = NonNullable<AreaTick['report']>;

/** An arena with its report blocks. */
function arenaOf(width: number, height: number) {
  const blocks = {
    blocksX: Math.ceil(width / BLOCK),
    blocksY: Math.ceil(height / BLOCK),
    cellSize: BLOCK,
  };
  return { width, height, blocks, area: new ActiveArea(width, height, blocks) };
}

type Arena = ReturnType<typeof arenaOf>;

/** A report with a bacterium in each of these blocks, as `[bx, by]`. */
function reportOf(
  arena: Arena,
  ...colonies: (readonly [number, number])[][]
): Report {
  const { blocksX, blocksY } = arena.blocks;
  return {
    colonies: [],
    eaters: [],
    poisoned: 0,
    blockCounts: colonies.map((held) => {
      const counts = new Uint32Array(blocksX * blocksY);
      for (const [bx, by] of held) {
        counts[by * blocksX + bx] = 1;
      }
      return counts;
    }),
  };
}

/** A tick whose report is the tick's before: two ticks of reach. */
function tickOf(step: number, report: Report | null, steps = 1): AreaTick {
  return {
    step,
    mostSteps: steps,
    escapeSteps: 0,
    report,
    reportStep: step - 1,
  };
}

/** Two ticks of a step, a child and a cell to spare. */
const REACH = 2 * (1 + 2);

/** The ticks a match runs the whole arena for, whatever it holds. */
const WHOLE_TICKS = 2 * AREA_HISTORY;

/** Plays the first ticks with that report, and returns the next step. */
function pastTheStart(arena: Arena, report: Report): number {
  for (let step = 1; step <= WHOLE_TICKS; step++) {
    expect(arena.area.next(tickOf(step, report))).toBeNull();
  }
  return WHOLE_TICKS + 1;
}

/** The cells of an arena that a rect covers, and the cells the rects draw. */
function coverage(arena: Arena, rects: readonly Rect[]) {
  const cells = new Uint8Array(arena.width * arena.height);
  let drawn = 0;
  for (const rect of rects) {
    if (
      rect.x < 0 ||
      rect.y < 0 ||
      rect.x + rect.width > arena.width ||
      rect.y + rect.height > arena.height
    ) {
      throw new Error(`A rect leaves the arena: ${JSON.stringify(rect)}`);
    }
    drawn += rect.width * rect.height;
    for (let y = rect.y; y < rect.y + rect.height; y++) {
      cells.fill(
        1,
        y * arena.width + rect.x,
        y * arena.width + rect.x + rect.width
      );
    }
  }
  return { cells, drawn };
}

/** The cells within `reach` of one of these blocks, as `[bx, by]`. */
function reached(
  arena: Arena,
  held: readonly (readonly [number, number])[],
  reach: number
): Uint8Array {
  const cells = new Uint8Array(arena.width * arena.height);
  for (const [bx, by] of held) {
    const toY = Math.min(arena.height, (by + 1) * BLOCK + reach);
    for (let y = Math.max(0, by * BLOCK - reach); y < toY; y++) {
      cells.fill(
        1,
        y * arena.width + Math.max(0, bx * BLOCK - reach),
        y * arena.width + Math.min(arena.width, (bx + 1) * BLOCK + reach)
      );
    }
  }
  return cells;
}

/** A fixed scatter of blocks, in clumps and alone. */
function scatter(arena: Arena, blocks: number, seed: number) {
  const { blocksX, blocksY } = arena.blocks;
  const held: (readonly [number, number])[] = [];
  let state = seed;
  for (let index = 0; index < blocks; index++) {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0;
    held.push([(state >>> 8) % blocksX, (state >>> 20) % blocksY]);
  }
  return held;
}

/** Throws at the first cell of `needed` the rects leave out. */
function expectCovered(
  arena: Arena,
  rects: readonly Rect[],
  needed: Uint8Array
): void {
  const { cells } = coverage(arena, rects);
  const missing = needed.findIndex((cell, at) => cell === 1 && cells[at] === 0);
  if (missing >= 0) {
    throw new Error(
      `Cell ${missing % arena.width}, ${Math.floor(missing / arena.width)} is left out`
    );
  }
}

describe('ActiveArea', () => {
  it('is half a report block fine on a small grid, a block on a big one', () => {
    expect(arenaOf(320, 180).area.grain).toBe(BLOCK / 2);
    expect(arenaOf(640, 360).area.grain).toBe(BLOCK / 2);
    expect(arenaOf(1280, 720).area.grain).toBe(BLOCK);
  });

  it('runs the whole arena while no report is in hand', () => {
    const arena = arenaOf(320, 180);

    for (let step = 1; step <= 12; step++) {
      expect(arena.area.next(tickOf(step, null))).toBeNull();
    }
  });

  it('runs the whole arena for the first ticks, and until it has run them', () => {
    const arena = arenaOf(320, 180);
    const report = reportOf(arena, [[10, 10]]);

    const next = pastTheStart(arena, report);

    expect(arena.area.next(tickOf(next, report))).not.toBeNull();
  });

  it('covers a block holding bacteria, grown by the reach since its report', () => {
    const arena = arenaOf(320, 180);
    const report = reportOf(arena, [[10, 10]]);
    const next = pastTheStart(arena, report);

    // The reach of 6 cells, rounded up to the lattice of 4.
    expect(arena.area.next(tickOf(next, report))).toEqual([
      { x: 80 - 8, y: 80 - 8, width: BLOCK + 16, height: BLOCK + 16 },
    ]);
  });

  it('rounds the reach up to whole blocks on a big grid', () => {
    const arena = arenaOf(1280, 720);
    const report = reportOf(arena, [[10, 10]]);
    const next = pastTheStart(arena, report);

    // The reach of 6 cells, rounded up to a block of 8.
    expect(arena.area.next(tickOf(next, report))).toEqual([
      { x: 80 - 8, y: 80 - 8, width: BLOCK + 16, height: BLOCK + 16 },
    ]);
  });

  it('counts as far as a wall shoves a bacterium in the reach', () => {
    const arena = arenaOf(320, 180);
    const report = reportOf(arena, [[10, 10]]);
    const next = pastTheStart(arena, report);

    // This tick's shove of 5 cells: 11 in all, 12 on the lattice.
    expect(
      arena.area.next({ ...tickOf(next, report), escapeSteps: 5 })
    ).toEqual([
      { x: 80 - 12, y: 80 - 12, width: BLOCK + 24, height: BLOCK + 24 },
    ]);
  });

  it('keeps the area on the arena', () => {
    const arena = arenaOf(100, 60);
    const { blocksX, blocksY } = arena.blocks;
    const report = reportOf(arena, [
      [0, 0],
      [blocksX - 1, blocksY - 1],
    ]);
    const next = pastTheStart(arena, report);

    // The last block is half off the arena: 100 and 60 are no multiples.
    expect(arena.area.next(tickOf(next, report))).toEqual([
      { x: 0, y: 0, width: 16, height: 16 },
      { x: 88, y: 48, width: 12, height: 12 },
    ]);
  });

  it('covers every block of every colony, and what lies between only where they reach', () => {
    const arena = arenaOf(320, 180);
    // A line across the arena, and a second colony far from it.
    const line = Array.from({ length: 30 }, (_, i) => [2 + i, 3] as const);
    const report = reportOf(arena, line, [[20, 18]]);
    const next = pastTheStart(arena, report);

    const rects = arena.area.next(tickOf(next, report));

    expect(rects).toEqual([
      { x: 8, y: 16, width: 30 * BLOCK + 16, height: BLOCK + 16 },
      { x: 152, y: 136, width: BLOCK + 16, height: BLOCK + 16 },
    ]);
  });

  it.each([
    ['a small grid', 316, 180],
    ['a big grid', 1280, 720],
  ])(
    'leaves out no cell within reach of a block with bacteria on %s',
    (_, width, height) => {
      const arena = arenaOf(width, height);
      const grain = arena.area.grain;
      const held = scatter(arena, 14, 0x5eed);
      const report = reportOf(arena, held.slice(0, 7), held.slice(7));
      const next = pastTheStart(arena, report);

      const rects = arena.area.next(tickOf(next, report));

      expect(rects).not.toBeNull();
      const onLattice = Math.ceil(REACH / grain) * grain;
      expectCovered(arena, rects ?? [], reached(arena, held, onLattice));
    }
  );

  it('leaves out no cell of the last ticks either, as the colonies move', () => {
    const arena = arenaOf(640, 360);
    const onLattice = Math.ceil(REACH / arena.area.grain) * arena.area.grain;
    let step = pastTheStart(arena, reportOf(arena, scatter(arena, 6, 1)));
    const lastTicks: Uint8Array[] = [];

    for (let seed = 2; seed < 40; seed++) {
      const held = scatter(arena, 6, seed);
      lastTicks.unshift(reached(arena, held, onLattice));
      lastTicks.length = Math.min(lastTicks.length, AREA_HISTORY + 1);

      const rects = arena.area.next(tickOf(step++, reportOf(arena, held)));

      // The first ticks after the start still cover the whole arena.
      for (const needed of rects == null ? [] : lastTicks) {
        expectCovered(arena, rects ?? [], needed);
      }
    }
  });

  it('puts a blob into one box', () => {
    const arena = arenaOf(640, 360);
    const { blocksX, blocksY } = arena.blocks;
    const disc: (readonly [number, number])[] = [];
    for (let by = 0; by < blocksY; by++) {
      for (let bx = 0; bx < blocksX; bx++) {
        if ((bx - 30) ** 2 + (by - 20) ** 2 <= 8 ** 2) {
          disc.push([bx, by]);
        }
      }
    }
    const report = reportOf(arena, disc);
    const next = pastTheStart(arena, report);

    // 17 blocks across, and the reach of 6 cells on the lattice of 4.
    expect(arena.area.next(tickOf(next, report))).toEqual([
      { x: 22 * BLOCK - 8, y: 12 * BLOCK - 8, width: 152, height: 152 },
    ]);
  });

  it('covers a colony stretched across the arena by a few rects, not by the box around it', () => {
    const arena = arenaOf(1280, 720);
    // A diagonal line, corner to corner.
    const line = Array.from({ length: 80 }, (_, i) => [2 * i, i] as const);
    const report = reportOf(arena, line);
    const next = pastTheStart(arena, report);

    const rects = arena.area.next(tickOf(next, report)) ?? [];

    expectCovered(arena, rects, reached(arena, line, BLOCK));
    const { drawn } = coverage(arena, rects);
    expect(rects.length).toBeGreaterThan(1);
    expect(rects.length).toBeLessThanOrEqual(12);
    // The box around the line is nearly the whole arena.
    expect(drawn).toBeLessThan(0.2 * arena.width * arena.height);
  });

  it('draws a dozen rects at most, however scattered the colonies are', () => {
    const arena = arenaOf(1280, 720);
    // Fifteen blocks, each too far from the next to share a rect cheaply.
    const apart: (readonly [number, number])[] = [];
    for (const by of [5, 35, 65]) {
      for (const bx of [10, 42, 74, 106, 138]) {
        apart.push([bx, by]);
      }
    }
    const report = reportOf(arena, apart);
    const next = pastTheStart(arena, report);

    const rects = arena.area.next(tickOf(next, report)) ?? [];

    expect(rects).toHaveLength(12);
    expectCovered(arena, rects, reached(arena, apart, BLOCK));
  });

  it('joins rects that cost more apart than the cells between them', () => {
    const arena = arenaOf(1280, 720);
    // Two blocks with two blocks between them.
    const report = reportOf(arena, [[20, 20]], [[23, 20]]);
    const next = pastTheStart(arena, report);

    expect(arena.area.next(tickOf(next, report))).toEqual([
      { x: 19 * BLOCK, y: 19 * BLOCK, width: 6 * BLOCK, height: 3 * BLOCK },
    ]);
  });

  it('keeps covering a spot for a few ticks after the colonies left it', () => {
    const arena = arenaOf(320, 180);
    const here = reportOf(arena, [[4, 4]]);
    const there = reportOf(arena, [[30, 15]]);
    let step = pastTheStart(arena, here);
    const left = { x: 24, y: 24, width: 24, height: 24 };
    const arrived = { x: 232, y: 112, width: 24, height: 24 };
    expect(arena.area.next(tickOf(step++, here))).toEqual([left]);

    for (let tick = 0; tick < AREA_HISTORY; tick++) {
      expect(arena.area.next(tickOf(step++, there))).toEqual([left, arrived]);
    }

    expect(arena.area.next(tickOf(step, there))).toEqual([arrived]);
  });

  it('runs the whole arena once the area covers most of it', () => {
    const arena = arenaOf(320, 180);
    const { blocksX, blocksY } = arena.blocks;
    const everyOther: (readonly [number, number])[] = [];
    for (let by = 0; by < blocksY; by += 2) {
      for (let bx = 0; bx < blocksX; bx += 2) {
        everyOther.push([bx, by]);
      }
    }
    const report = reportOf(arena, everyOther);
    const next = pastTheStart(arena, report);

    expect(arena.area.next(tickOf(next, report))).toBeNull();
  });

  it('runs the whole arena when the report is further behind than the reach kept', () => {
    const arena = arenaOf(320, 180);
    const report = reportOf(arena, [[10, 10]]);
    const next = pastTheStart(arena, report);

    expect(
      arena.area.next({ ...tickOf(next, report), reportStep: 0 })
    ).toBeNull();
  });

  it('starts a new match on the whole arena', () => {
    const arena = arenaOf(320, 180);
    const report = reportOf(arena, [[10, 10]]);
    const next = pastTheStart(arena, report);
    expect(arena.area.next(tickOf(next, report))).not.toBeNull();

    arena.area.restart();

    // The masks of the last match are not this one's.
    pastTheStart(arena, report);
  });
});

describe('reachSinceReport', () => {
  it('adds up the reach of the ticks since the report and of its own tick', () => {
    // Newest first: this tick, then the three before - the report's.
    expect(reachSinceReport([4, 3, 5, 6, 9], 3)).toBe(4 + 3 + 5 + 6);
  });

  it('knows no reach once a tick that counts is no longer kept', () => {
    expect(reachSinceReport([4, 3, 5], 3)).toBeNull();
  });
});
