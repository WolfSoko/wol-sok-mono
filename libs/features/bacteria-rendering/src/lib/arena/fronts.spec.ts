import type { BlockCounts } from '@wolsok/feat-shared-bacteria-engine';
import { Front, FrontTracker, MIN_PRESENT, SHOWN, turnTowards } from './fronts';

const TICK_SEC = 1 / 30;
const WIDTH = 5;
const HEIGHT = 3;
/** The block in the middle, where the two colonies meet. */
const MIDDLE = { bx: 2, by: 1 };

/**
 * Two colonies side by side: A holds the two left columns, B the two right
 * ones, and they share the middle column - `a` and `b` bacteria in each of
 * its blocks.
 */
function sideBySide(a: number, b: number, width = WIDTH): BlockCounts {
  const counts = [
    new Uint32Array(width * HEIGHT),
    new Uint32Array(width * HEIGHT),
  ];
  const middle = Math.floor(width / 2);
  for (let by = 0; by < HEIGHT; by++) {
    for (let bx = 0; bx < width; bx++) {
      const block = by * width + bx;
      if (bx < middle) {
        counts[0][block] = 20;
      } else if (bx > middle) {
        counts[1][block] = 20;
      } else {
        counts[0][block] = a;
        counts[1][block] = b;
      }
    }
  }
  return { blocksX: width, blocksY: HEIGHT, cellSize: 8, counts };
}

/** Plays `seconds` of ticks, the middle going from one split to another. */
function play(
  tracker: FrontTracker,
  seconds: number,
  from: [number, number],
  to: [number, number] = from
): void {
  const ticks = Math.round(seconds / TICK_SEC);
  for (let tick = 1; tick <= ticks; tick++) {
    const t = tick / ticks;
    const a = Math.round(from[0] + (to[0] - from[0]) * t);
    const b = Math.round(from[1] + (to[1] - from[1]) * t);
    tracker.update(sideBySide(a, b), TICK_SEC);
  }
}

function fronts(tracker: FrontTracker): Front[] {
  const shown: Front[] = [];
  tracker.forEach((front) => shown.push({ ...front }));
  return shown;
}

function middleFront(tracker: FrontTracker): Front | undefined {
  return fronts(tracker).find(
    (front) => front.bx === MIDDLE.bx && front.by === MIDDLE.by
  );
}

describe('FrontTracker', () => {
  it('shows nothing before any counts', () => {
    const tracker = new FrontTracker();
    tracker.update(null, TICK_SEC);
    expect(fronts(tracker)).toEqual([]);
  });

  it('shows no front where one colony is alone', () => {
    const tracker = new FrontTracker();
    play(tracker, 2, [30, 0], [10, 0]);
    expect(fronts(tracker)).toEqual([]);
  });

  it('shows no front where two colonies hold each other', () => {
    const tracker = new FrontTracker();
    play(tracker, 3, [15, 15]);
    expect(fronts(tracker)).toEqual([]);
  });

  it('names the colony gaining ground as the winner, pushing towards the loser', () => {
    const tracker = new FrontTracker();
    play(tracker, 1, [15, 15]);
    play(tracker, 1, [15, 15], [28, 2]);

    const front = middleFront(tracker);
    expect(front?.winner).toBe(0);
    expect(front?.intensity).toBeGreaterThan(0.5);
    // A sits to the left, B to the right: A pushes right.
    expect(Math.cos(front?.angle ?? Math.PI)).toBeGreaterThan(0.9);
  });

  it('points the other way when the other colony gains', () => {
    const tracker = new FrontTracker();
    play(tracker, 1, [15, 15]);
    play(tracker, 1, [15, 15], [2, 28]);

    const front = middleFront(tracker);
    expect(front?.winner).toBe(1);
    expect(Math.cos(front?.angle ?? 0)).toBeLessThan(-0.9);
  });

  it('shows a clearer lead more strongly', () => {
    const slow = new FrontTracker();
    play(slow, 1, [15, 15]);
    play(slow, 1, [15, 15], [18, 12]);
    const fast = new FrontTracker();
    play(fast, 1, [15, 15]);
    play(fast, 1, [15, 15], [28, 2]);

    expect(middleFront(fast)?.intensity ?? 0).toBeGreaterThan(
      middleFront(slow)?.intensity ?? 0
    );
  });

  it('fades once the front stands still again', () => {
    const tracker = new FrontTracker();
    play(tracker, 1, [15, 15]);
    play(tracker, 1, [15, 15], [24, 6]);
    expect(middleFront(tracker)).toBeDefined();

    play(tracker, 4, [24, 6]);
    expect(middleFront(tracker)).toBeUndefined();
  });

  it('turns with the fight: fades out, then shows the new winner', () => {
    const tracker = new FrontTracker();
    play(tracker, 1, [15, 15]);
    play(tracker, 1, [15, 15], [26, 4]);
    expect(middleFront(tracker)?.winner).toBe(0);

    // B strikes back: A's colour fades before B's shows.
    const winners: (number | null)[] = [];
    const ticks = Math.round(1.2 / TICK_SEC);
    for (let tick = 1; tick <= ticks; tick++) {
      const a = Math.round(26 - (24 * tick) / ticks);
      tracker.update(sideBySide(a, 30 - a), TICK_SEC);
      winners.push(middleFront(tracker)?.winner ?? null);
    }
    const lastA = winners.lastIndexOf(0);
    const firstB = winners.indexOf(1);
    expect(firstB).toBeGreaterThan(lastA);
    // Between the two, the front is gone for a moment: no colour jumps.
    expect(winners.slice(lastA + 1, firstB)).toContain(null);
    expect(winners.slice(firstB)).not.toContain(0);
    expect(middleFront(tracker)?.winner).toBe(1);
  });

  it('takes strays for no front', () => {
    const tracker = new FrontTracker();
    const strays = MIN_PRESENT - 1;
    const counts = (a: number): BlockCounts => {
      const blocks = sideBySide(a, 0);
      blocks.counts[1].fill(0);
      blocks.counts[1][MIDDLE.by * WIDTH + MIDDLE.bx] = strays;
      return blocks;
    };
    for (let tick = 0; tick < 60; tick++) {
      tracker.update(counts(10 + tick), TICK_SEC);
    }
    expect(fronts(tracker)).toEqual([]);
  });

  it('drops a block from the front once the loser has left it', () => {
    const tracker = new FrontTracker();
    play(tracker, 1, [15, 15]);
    play(tracker, 0.5, [15, 15], [26, 4]);
    expect(middleFront(tracker)?.winner).toBe(0);

    // A took the block whole: the fight goes on beside it, not in it.
    play(tracker, 0.2, [26, 4], [30, 0]);
    play(tracker, 1.5, [30, 0]);
    expect(middleFront(tracker)).toBeUndefined();
  });

  it('eases what shows between counts, without reading them again', () => {
    const tracker = new FrontTracker();
    play(tracker, 1, [15, 15]);
    play(tracker, 0.3, [15, 15], [26, 4]);
    const counts = sideBySide(26, 4);
    tracker.update(counts, TICK_SEC);
    const before = middleFront(tracker)?.intensity ?? 0;

    // Frames without a new tick: the same counts, read once.
    for (let frame = 0; frame < 3; frame++) {
      tracker.update(counts, TICK_SEC);
    }
    expect(middleFront(tracker)?.intensity ?? 0).toBeGreaterThanOrEqual(before);
  });

  it('starts over on an arena of another size', () => {
    const tracker = new FrontTracker();
    play(tracker, 1, [15, 15]);
    play(tracker, 1, [15, 15], [28, 2]);
    expect(fronts(tracker).length).toBeGreaterThan(0);

    tracker.update(sideBySide(28, 2, 7), TICK_SEC);
    expect(fronts(tracker)).toEqual([]);
  });

  it('takes a third colony of strays for neither winner nor loser', () => {
    const tracker = new FrontTracker();
    /** Two colonies side by side, and two strays of a third in the middle. */
    const withStrays = (a: number, b: number): BlockCounts => {
      const blocks = sideBySide(a, b);
      const strays = new Uint32Array(WIDTH * HEIGHT);
      strays[MIDDLE.by * WIDTH + MIDDLE.bx] = 2;
      return { ...blocks, counts: [...blocks.counts, strays] };
    };
    for (let tick = 0; tick < 30; tick++) {
      tracker.update(withStrays(15, 15), TICK_SEC);
    }
    for (let tick = 1; tick <= 30; tick++) {
      const a = 15 + Math.round((13 * tick) / 30);
      tracker.update(withStrays(a, 30 - a), TICK_SEC);
    }

    const front = middleFront(tracker);
    expect(front?.winner).toBe(0);
    // Along the A/B front, not towards the strays in the middle.
    expect(Math.cos(front?.angle ?? Math.PI)).toBeGreaterThan(0.9);
  });

  it('keeps a colony beside the block out of the fight in it', () => {
    const tracker = new FrontTracker();
    /** A and B meet in the middle; a third colony sits just above it. */
    const withNeighbour = (a: number, b: number): BlockCounts => {
      const blocks = sideBySide(a, b);
      const neighbour = new Uint32Array(WIDTH * HEIGHT);
      neighbour[(MIDDLE.by - 1) * WIDTH + MIDDLE.bx] = 30;
      return { ...blocks, counts: [...blocks.counts, neighbour] };
    };
    for (let tick = 0; tick < 30; tick++) {
      tracker.update(withNeighbour(15, 15), TICK_SEC);
    }
    for (let tick = 1; tick <= 30; tick++) {
      const a = 15 + Math.round((13 * tick) / 30);
      tracker.update(withNeighbour(a, 30 - a), TICK_SEC);
    }

    expect(middleFront(tracker)?.winner).toBe(0);
  });

  it('keeps a colony that leaves the block for its neighbour out of its fight', () => {
    const tracker = new FrontTracker();
    /**
     * A and B meet in the middle; a third colony holds the block above it
     * and has `c` bacteria in the middle itself.
     */
    const withNeighbour = (a: number, b: number, c: number): BlockCounts => {
      const blocks = sideBySide(a, b);
      const third = new Uint32Array(WIDTH * HEIGHT);
      third[(MIDDLE.by - 1) * WIDTH + MIDDLE.bx] = 30;
      third[MIDDLE.by * WIDTH + MIDDLE.bx] = c;
      return { ...blocks, counts: [...blocks.counts, third] };
    };
    for (let tick = 0; tick < 30; tick++) {
      tracker.update(withNeighbour(10, 20, 30), TICK_SEC);
    }
    // The third colony leaves the middle within the first half second - its
    // share there falls fastest - while A pushes B back for a second.
    for (let tick = 1; tick <= 30; tick++) {
      const t = tick / 30;
      tracker.update(
        withNeighbour(
          Math.round(10 + 15 * t),
          Math.round(20 - 15 * t),
          Math.max(0, Math.round(30 * (1 - 2 * t)))
        ),
        TICK_SEC
      );
    }

    const front = middleFront(tracker);
    expect(front?.winner).toBe(0);
    // Into B on the right, not up into the third colony.
    expect(Math.cos(front?.angle ?? Math.PI)).toBeGreaterThan(0.9);
  });

  it('shows no winner while the way it pushes is not known', () => {
    const tracker = new FrontTracker();
    /** Both colonies spread evenly over the same blocks: no way to tell. */
    const mixed = (a: number, b: number): BlockCounts => ({
      blocksX: WIDTH,
      blocksY: HEIGHT,
      cellSize: 8,
      counts: [
        new Uint32Array(WIDTH * HEIGHT).fill(a),
        new Uint32Array(WIDTH * HEIGHT).fill(b),
      ],
    });
    for (let tick = 0; tick < 30; tick++) {
      tracker.update(mixed(15, 15), TICK_SEC);
    }
    for (let tick = 1; tick <= 30; tick++) {
      const a = 15 + Math.round((13 * tick) / 30);
      tracker.update(mixed(a, 30 - a), TICK_SEC);
    }

    expect(fronts(tracker)).toEqual([]);
  });

  it('finds the way afresh when a fight comes back to a block', () => {
    const tracker = new FrontTracker();
    // A pushes east through the middle: its way is known there.
    play(tracker, 1, [15, 15]);
    play(tracker, 1, [15, 15], [28, 2]);
    expect(middleFront(tracker)?.winner).toBe(0);

    // The block settles - A alone - and the fight comes back mixed: both
    // colonies spread evenly, so no way can be told.
    const mixed = (a: number, b: number): BlockCounts => ({
      blocksX: WIDTH,
      blocksY: HEIGHT,
      cellSize: 8,
      counts: [
        new Uint32Array(WIDTH * HEIGHT).fill(a),
        new Uint32Array(WIDTH * HEIGHT).fill(b),
      ],
    });
    for (let tick = 0; tick < 60; tick++) {
      tracker.update(mixed(30, 0), TICK_SEC);
    }
    for (let tick = 0; tick < 30; tick++) {
      tracker.update(mixed(15, 15), TICK_SEC);
    }
    for (let tick = 1; tick <= 30; tick++) {
      const a = 15 + Math.round((13 * tick) / 30);
      tracker.update(mixed(a, 30 - a), TICK_SEC);
    }

    expect(middleFront(tracker)).toBeUndefined();
  });

  it('forgets everything on a reset: a jump of the war is no fight', () => {
    const tracker = new FrontTracker();
    play(tracker, 1, [15, 15]);
    tracker.reset();
    // Straight after the reset the counts stand somewhere else entirely.
    play(tracker, 0.5, [28, 2]);

    expect(fronts(tracker)).toEqual([]);
  });

  it('shows nothing fainter than SHOWN', () => {
    const tracker = new FrontTracker();
    play(tracker, 1, [15, 15]);
    play(tracker, 1, [15, 15], [20, 10]);
    for (const front of fronts(tracker)) {
      expect(front.intensity).toBeGreaterThanOrEqual(SHOWN);
    }
  });
});

describe('turnTowards', () => {
  it('turns the short way round', () => {
    const from = Math.PI * 0.9;
    const to = -Math.PI * 0.9;
    const halfway = turnTowards(from, to, 0.5);
    expect(Math.cos(halfway)).toBeCloseTo(-1, 5);
  });

  it('arrives at the target', () => {
    expect(turnTowards(0.2, 1.4, 1)).toBeCloseTo(1.4, 10);
  });
});
